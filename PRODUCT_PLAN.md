# RoomMuse Product and Revamp Plan

## Product promise

RoomMuse should remove the friction between “I like this room” and “my room is actually finished.” It is not a generic mood-board app or a plain expense spreadsheet. Every reference must become a decision, every decision can become an order, every order has a landing date, and every art file can be tested at real scale before money or wall damage is involved.

## Primary user journey

1. **Define the room:** enter budget, wall dimensions, and paint color.
2. **Establish direction:** collect inspiration, then write the exact detail worth borrowing from each image.
3. **Source intentionally:** add every candidate lamp, textile, frame, print, and object before buying it.
4. **Compare and commit:** move items from Idea → Shortlist → Ordered rather than keeping dozens of browser tabs.
5. **Design the wall:** upload licensed PDFs/images, enter print dimensions, and arrange them on one or more proportional walls.
6. **Produce selectively:** test-print cheaply, then upgrade only the final centerpiece works to archival printing.
7. **Receive cleanly:** track ETAs and close the loop when pieces arrive.
8. **Install and style:** use the task list to sequence measuring, printing, framing, hanging, lighting, and finishing touches.

## Design direction for this living room

### Core idea

**Warm, quirky, collected, culturally specific, and musically literate.** Avoid the flattened “beige boho” look where every item feels like it came from the same trend cycle.

### Visual ingredients

- Multiple low warm-light sources rather than one bright overhead fixture
- Deep dark wood or black accents to ground the room
- Rust, terracotta, amber, olive, parchment, and one surprising accent color
- Mixed frame finishes with a controlled outer-size system
- Licensed work by Peruvian and Indigenous artists, with the artist and source preserved in the Art Library
- Music posters, concert ephemera, album-related typography, or photography that reflects real taste rather than decorative clichés
- Existing plants used as architectural shapes: one tall plant, one trailing plant, and grouped smaller plants rather than evenly scattering pots
- Tactile pillows and one substantial throw, using different textures rather than many unrelated patterns
- One humorous, strange, sculptural, or unexpected object to keep the room from becoming too polished

## Purchasing hierarchy

Spend in this order so early purchases unlock later decisions:

1. **Lighting:** determines the room’s emotional baseline.
2. **Large wall composition:** determines frame sizes, print spend, and visual balance.
3. **Textiles:** connects the art palette to the sofa and softens the space.
4. **Plant placement and vessels:** works with the existing plant collection before buying more plants.
5. **Small objects:** only after the major composition is stable.

A useful budget split is:

- 25–30% lighting
- 25–35% art, printing, and frames
- 15–20% textiles
- 10–15% plant pots/stands and hardware
- 10–15% flexible reserve for returns, shipping, and the one special object

RoomMuse does not force this split; it is a planning benchmark, not a rule.

## Art and wall workflow

1. Measure wall width and height in inches.
2. Add a separate RoomMuse wall for each meaningful surface.
3. Upload the original high-resolution PDF/image and preserve the artist/source/license link.
4. Enter intended print dimensions, not frame dimensions.
5. Place pieces at scale and test frame/mat treatments.
6. Print inexpensive full-size proofs and tape them up with painter’s tape.
7. View the wall in daylight and at night with the planned lamps on.
8. Adjust spacing in RoomMuse, then print final files.
9. Buy or order frames only after the layout is stable.
10. Photograph the installed wall and save it to the Inspiration board as the new baseline.

## Lighting system

Build three layers:

- **Ambient:** a dimmable floor lamp or paper lantern that fills the room softly
- **Task:** a focused lamp near reading/seating
- **Accent:** a small table, mushroom, globe, or wall light that creates a warm pool near art or plants

Prefer warm bulbs, generally 2200–2700K, with high color rendering where possible. Keep visible bulbs and lamps on compatible dimmers. The exact wattage depends on the fixture and room; the goal is multiple controllable sources, not maximum brightness.

## Data model

- `settings`: total budget and default wall properties
- `items`: purchase candidates, order state, costs, links, screenshots, zones, and dates
- `inspiration`: visual references, source links, notes, and tags
- `art_assets`: PDFs/images, dimensions, artist/source, rights notes, shop, cost, and print status
- `wall_layouts`: one or more walls with proportional frame positions and treatments stored as JSON
- `tasks`: physical next actions and phases
- `room-files`: private Supabase Storage bucket for images and PDFs

Every Supabase table is protected by Row Level Security using `auth.uid() = user_id`. Storage paths begin with the signed-in user ID.

## Technical architecture

- **Frontend:** semantic HTML, modular vanilla JavaScript, responsive CSS
- **Hosting:** GitHub Pages via GitHub Actions
- **Backend:** Supabase Auth, Postgres, and private Storage
- **Authentication:** email magic link
- **Offline mode:** localStorage for records, IndexedDB for uploaded files, service-worker cache
- **Wall rendering:** proportional CSS positioning with pointer-based dragging/resizing
- **PDF preview:** first-page rasterization through PDF.js
- **Backup:** JSON export; local-mode JSON import

This architecture keeps hosting simple and inexpensive while preserving a real backend and cross-device experience.

## Definition of done for the room

The room is finished when:

- every visible light source is warm and intentional;
- the main wall has a stable composition with documented art sources;
- the sofa textiles repeat at least two colors from the wall art;
- plants are grouped and placed by shape/height rather than convenience;
- packaging, temporary prints, and unframed “maybe” pieces are gone;
- all RoomMuse orders are Delivered, Returned, or Skipped;
- remaining budget is known rather than guessed;
- the room looks coherent in both daylight and evening light.
