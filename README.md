# Living Room Plan

Living Room Plan is a mobile-first, installable web app for planning a living-room redesign. It combines a shopping tracker, budget, delivery timeline, inspiration board, art-file library, proportional gallery-wall planner, task list, and a Seattle printing guide.

It runs in two modes:

- **Local mode:** works immediately, offline, with no account. Records use `localStorage`; uploaded files use IndexedDB.
- **Synced mode:** Supabase magic-link authentication, Postgres data, private file storage, and cross-device sync.

The frontend is static and deploys directly from GitHub Pages. There is no server process to maintain.

## What is included

- Dashboard with total budget, committed spend, delivered spend, open decisions, tasks, and arrivals
- Purchase tracker for art, frames, lamps, textiles, plants, furniture, hardware, and printing
- Batch product-link import with AI-assisted product lookup and room-gap recommendations
- Product/vendor links, direct image links or uploaded screenshots, dimensions, room zone, priority, quantities, tax, shipping, order date, ETA, and delivery date
- Delivery timeline for ordered and shipped pieces
- Inspiration board with image upload, source links, concrete takeaways, and tags
- Art library for PDFs and images, print dimensions, artist/source, rights notes, print shop, cost, and production status
- Multi-wall gallery studio with real wall dimensions, draggable/resizable art, frame colors, mat colors, mat widths, rotation, and print/save layout
- Capitol Hill / Seattle print guide
- Offline PWA support and Add to Home Screen behavior
- JSON data export/import in local mode
- Supabase Row Level Security and private file bucket

## 1. Run it locally

From the project folder:

```bash
python3 -m http.server 4173
```

Open `http://localhost:4173`.

The app starts in local mode because `config.js` is blank. This means no cloud database is connected yet. Records are stored in the current browser with `localStorage`, and uploaded files are stored in IndexedDB. Add a few items and test the Wall Studio before configuring sync.

## 2. Create the Supabase backend

1. Create a Supabase project.
2. Open **SQL Editor** and run all of [`supabase/schema.sql`](./supabase/schema.sql).
3. In **Authentication → URL Configuration**, add:
   - `http://localhost:4173`
   - your final GitHub Pages URL, such as `https://YOUR_USERNAME.github.io/living-room-revamp/`
4. In the project’s **Connect** dialog, copy the project URL and publishable key.
5. Edit `config.js`:

```js
window.ROOM_REVAMP_CONFIG = {
  supabaseUrl: "https://YOUR_PROJECT.supabase.co",
  supabasePublishableKey: "YOUR_PUBLISHABLE_KEY",
  appName: "Living Room Plan"
};
```

The publishable key is intended for browser apps when Row Level Security is enabled. **Never put a secret or service-role key in this repository.** The code also accepts the older `supabaseAnonKey` setting for backward compatibility.

After refreshing, the app will show a magic-link sign-in gate. Every signed-in user sees only their own database rows and private files.

Local browser data is not uploaded automatically when you turn on Supabase. Export a JSON backup first, then re-add existing records after you connect or add a one-time migration before switching modes.

## 3. Enable product AI

The Shopping page can always add pasted links. Automatic product details and room recommendations use the authenticated `analyze-products` Supabase Edge Function so the OpenAI key never appears in browser code.

Install the Supabase CLI, then link and deploy:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set OPENAI_API_KEY=YOUR_OPENAI_API_KEY
supabase functions deploy analyze-products
```

The function uses `gpt-5.6-luna` by default for a lower-cost lookup. To choose another supported model:

```bash
supabase secrets set OPENAI_MODEL=gpt-5.6-luna
```

If the database already existed before this feature was added, run [`supabase/schema.sql`](./supabase/schema.sql) again to add the saved-analysis columns.

## 4. Put it on GitHub

Using GitHub CLI:

```bash
git init
git add .
git commit -S -m "feat: launch living room planner"
git branch -M main
gh repo create living-room-revamp --public --source=. --remote=origin --push
```

The included workflow at `.github/workflows/pages.yml` deploys on every push to `main`.

In the repository, open **Settings → Pages** and make sure the source is **GitHub Actions**. Your app will appear at:

```text
https://YOUR_USERNAME.github.io/living-room-revamp/
```

A public repository does **not** make your room data public. The static interface is visible, but Supabase authentication, Row Level Security, and private Storage protect the actual project records and uploads.

## 5. Add it to your phone

Open the GitHub Pages URL in Safari or Chrome and use **Add to Home Screen**. The app includes a manifest, app icon, and service worker, so it behaves like a lightweight app.

## Recommended room workflow

1. Measure the wall, sofa, outlets, windows, and clear walking paths.
2. Set one total budget and add every candidate purchase before ordering.
3. Build the inspiration board around exact stealable details rather than vague vibes.
4. Upload art PDFs/images and test their real dimensions in Wall Studio.
5. Print cheap full-size proofs first and tape them to the wall.
6. Buy frames after the layout is stable.
7. Use warm dimmable bulbs, usually in the 2200–2700K range, and light the room from several low sources rather than one harsh ceiling light.
8. Mark pieces delivered only after inspecting them and entering the final cost.

## Project structure

```text
.
├── index.html
├── styles.css
├── config.js
├── config.example.js
├── manifest.webmanifest
├── sw.js
├── assets/
│   └── icon.svg
├── js/
│   ├── app.js
│   ├── store.js
│   └── wall-studio.js
├── supabase/
│   ├── schema.sql
│   └── functions/
│       └── analyze-products/
│           └── index.ts
└── .github/workflows/
    └── pages.yml
```

## Notes

- PDF thumbnails are rendered client-side with PDF.js from a pinned CDN version.
- Supabase JS is loaded from a CDN when synced mode is configured; core local-mode records remain usable offline after the app has been cached.
- Local uploaded files stay in the browser where they were added. Configure Supabase to make uploads available across devices.
- The print guide contains direct shop links so you can request live quotes; printing prices and turnaround times can change.
