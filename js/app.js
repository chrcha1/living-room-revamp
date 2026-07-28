import { store } from './store.js';
import { createWallStudio, filePreviewUrl } from './wall-studio.js';

const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const toastEl = document.querySelector('#toast');

const nav = [
  ['dashboard', 'Overview', '◫'],
  ['shop', 'Shopping', '◒'],
  ['deliveries', 'Deliveries', '⌁'],
  ['inspiration', 'Inspiration', '✦'],
  ['wall', 'Wall Studio', '▣'],
  ['print', 'Print Guide', '⌘'],
  ['settings', 'Settings', '⚙']
];

const categories = ['Art', 'Frames', 'Lighting', 'Textiles', 'Plants', 'Furniture', 'Hardware', 'Printing', 'Other'];
const statuses = ['Idea', 'Shortlist', 'Ordered', 'Shipped', 'Delivered', 'Returned', 'Skipped'];
const priorities = ['High', 'Medium', 'Low'];
const artStatuses = ['Considering', 'File ready', 'Needs editing', 'Ready to print', 'Printed', 'Framed', 'Hung'];

const state = {
  route: routeFromHash(),
  items: [], inspiration: [], art_assets: [], wall_layouts: [], tasks: [], settings: [],
  previews: {}, inspirationPreviews: {}, itemPreviews: {},
  filters: { category: 'All', status: 'All', query: '' },
  loading: true,
  error: '',
  wallStudio: null,
  activeWallId: localStorage.getItem('roommuse:active-wall') || ''
};

window.addEventListener('hashchange', () => {
  state.route = routeFromHash();
  render();
});
window.addEventListener('roommuse:auth-change', async () => {
  await refreshData();
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(console.warn));
}

await refreshData();

async function refreshData() {
  state.loading = true;
  state.error = '';
  render();
  if (store.mode === 'supabase' && !store.user) {
    state.loading = false;
    render();
    return;
  }
  try {
    const [settings, items, inspiration, art_assets, wall_layouts, tasks] = await Promise.all([
      store.list('settings'), store.list('items'), store.list('inspiration'),
      store.list('art_assets'), store.list('wall_layouts'), store.list('tasks')
    ]);
    Object.assign(state, { settings, items, inspiration, art_assets, wall_layouts, tasks });
    await hydratePreviews();
  } catch (error) {
    console.error(error);
    state.error = error.message || 'Could not load your room data.';
  } finally {
    state.loading = false;
    render();
  }
}

async function hydratePreviews() {
  const artPairs = await Promise.all(state.art_assets.map(async asset => [asset.id, await filePreviewUrl(asset, p => store.resolveFile(p))]));
  state.previews = Object.fromEntries(artPairs);
  const inspPairs = await Promise.all(state.inspiration.map(async card => {
    const url = card.image_url || card.source_url || await store.resolveFile(card.file_path);
    return [card.id, url];
  }));
  state.inspirationPreviews = Object.fromEntries(inspPairs);
  const itemPairs = await Promise.all(state.items.map(async item => {
    const url = item.image_url || await store.resolveFile(item.file_path);
    return [item.id, url];
  }));
  state.itemPreviews = Object.fromEntries(itemPairs);
}

function render() {
  const route = state.route;
  app.innerHTML = `
    <aside class="sidebar">
      <a class="brand" href="#dashboard" aria-label="Living Room Plan home">
        <span class="brand-mark">R</span>
        <span><b>Room Plan</b><small>living room</small></span>
      </a>
      <nav class="side-nav" aria-label="Main navigation">
        ${nav.map(([id, label, icon]) => `<a href="#${id}" class="nav-link ${route === id ? 'active' : ''}"><span>${icon}</span>${label}</a>`).join('')}
      </nav>
      <div class="sidebar-note">
        <span class="tiny-dot ${store.mode === 'supabase' ? (store.user ? 'online' : 'warn') : 'local'}"></span>
        <div><b>${store.mode === 'supabase' ? (store.user ? 'Synced' : 'Sign in to sync') : 'Local mode'}</b><small>${store.mode === 'supabase' ? (store.user?.email || 'Supabase connected') : 'Works offline on this device'}</small></div>
      </div>
    </aside>

    <main class="main">
      ${topbar(route)}
      <section class="page" id="page-content">
        ${state.loading ? loadingView() : state.error ? errorView() : (store.mode === 'supabase' && !store.user) ? authView() : pageFor(route)}
      </section>
    </main>

    <nav class="mobile-nav" aria-label="Mobile navigation">
      ${nav.map(([id, label, icon]) => `<a href="#${id}" class="${route === id ? 'active' : ''}"><span>${icon}</span><small>${label === 'Wall Studio' ? 'Wall' : label}</small></a>`).join('')}
    </nav>
  `;
  bindPageEvents();
  if (!state.loading && !state.error && route === 'wall' && !(store.mode === 'supabase' && !store.user)) initWallStudio();
}

function topbar(route) {
  const meta = {
    dashboard: ['Living room plan', 'Budget, tasks, purchases, and deliveries.'],
    shop: ['Shopping list', 'Compare options and track what you order.'],
    deliveries: ['Deliveries', 'Track ordered, shipped, and delivered items.'],
    inspiration: ['Inspiration', 'Save useful room references and notes.'],
    wall: ['Wall Studio', 'Arrange art using your wall measurements.'],
    print: ['Print Guide', 'Plan test prints, final prints, and framing.'],
    settings: ['Settings', 'Budget, data storage, and backups.']
  }[route] || ['Living Room Plan', 'Living room project'];
  return `
    <header class="topbar">
      <div><h1>${meta[0]}</h1><p>${meta[1]}</p></div>
      <div class="top-actions">
        ${route === 'shop' ? '<button class="button primary" data-add-item>+ Add item</button>' : ''}
        ${route === 'inspiration' ? '<button class="button primary" data-add-inspiration>+ Add inspiration</button>' : ''}
        ${route === 'wall' ? '<button class="button primary" data-add-art>+ Add art file</button>' : ''}
      </div>
    </header>`;
}

function pageFor(route) {
  switch (route) {
    case 'shop': return shopPage();
    case 'deliveries': return deliveriesPage();
    case 'inspiration': return inspirationPage();
    case 'wall': return wallPage();
    case 'print': return printPage();
    case 'settings': return settingsPage();
    default: return dashboardPage();
  }
}

function dashboardPage() {
  const totals = calculateTotals();
  const budget = Number(currentSettings().budget || 0);
  const remaining = budget - totals.committed;
  const pct = budget ? Math.min(100, Math.round((totals.committed / budget) * 100)) : 0;
  const missingPurchasePrices = state.items.filter(item => ['Ordered', 'Shipped', 'Delivered'].includes(item.status) && itemTotal(item) === 0);
  const arrivals = state.items.filter(i => ['Ordered', 'Shipped'].includes(i.status)).sort(byEta).slice(0, 4);
  const prioritiesNow = state.items.filter(i => i.priority === 'High' && !['Delivered','Skipped','Returned'].includes(i.status)).slice(0, 4);
  const openTasks = state.tasks.filter(t => !t.done).slice(0, 5);

  return `
    <div class="hero-grid">
      <article class="hero-card main-hero">
        <div>
          <span class="eyebrow">Room direction</span>
          <h2>Warm, personal, and practical.</h2>
          <p>Build the room around art, music, warm lighting, textured fabrics, dark wood, and the plants you already own. Include Peruvian and Indigenous art that you have permission to display. Choose pieces you genuinely like instead of following one trend.</p>
        </div>
        <div class="palette" aria-label="Suggested palette">
          ${['#2f2a24','#b65c48','#d49463','#7b8f70','#e7d8c7'].map(c => `<span style="--c:${c}" title="${c}"></span>`).join('')}
        </div>
      </article>
      <article class="hero-card budget-card">
        <div class="metric-label">Budget remaining</div>
        <div class="giant-number ${remaining < 0 ? 'negative' : ''}">${money(remaining)}</div>
        <div class="budget-track"><span style="width:${pct}%"></span></div>
        <div class="split-note"><span>${money(totals.committed)} committed</span><span>${money(budget)} plan</span></div>
        ${missingPurchasePrices.length ? `<a class="budget-warning" href="#deliveries">${missingPurchasePrices.length} purchased ${missingPurchasePrices.length === 1 ? 'item needs' : 'items need'} a paid price →</a>` : ''}
        <button class="text-button" data-route-settings>Edit budget →</button>
      </article>
    </div>

    <div class="metric-grid">
      ${metric('Spent', money(totals.spent), `${state.items.filter(i => i.status === 'Delivered').length} delivered pieces`, '↘')}
      ${metric('On the way', String(arrivals.length), arrivals[0]?.eta_date ? `Next: ${friendlyDate(arrivals[0].eta_date)}` : 'No active deliveries', '⌁')}
      ${metric('Art files', String(state.art_assets.length), `${state.art_assets.filter(a => ['Ready to print','Printed','Framed','Hung'].includes(a.print_status)).length} print-ready or beyond`, '▣')}
      ${metric('Decisions open', String(state.items.filter(i => ['Idea','Shortlist'].includes(i.status)).length), 'Ideas and shortlists', '✦')}
    </div>

    <div class="two-column">
      <article class="panel">
        <div class="panel-heading"><div><span class="eyebrow">Tasks</span><h2>Next steps</h2></div><button class="text-button" data-add-task>+ Add task</button></div>
        <div class="task-list">
          ${openTasks.length ? openTasks.map(taskRow).join('') : emptyMini('Everything is checked off. Add the next physical action.')}
        </div>
      </article>
      <article class="panel">
        <div class="panel-heading"><div><span class="eyebrow">High priority</span><h2>Priority purchases</h2></div><a class="text-button" href="#shop">See all →</a></div>
        <div class="priority-list">
          ${prioritiesNow.length ? prioritiesNow.map(item => `
            <button class="priority-row" data-edit-item="${item.id}">
              <span class="category-orb ${slug(item.category)}">${item.category?.[0] || '?'}</span>
              <span><b>${esc(item.title)}</b><small>${esc(item.status)} · ${money(itemTotal(item))}</small></span>
              <span>→</span>
            </button>`).join('') : emptyMini('Mark key purchases “High” priority and they will appear here.')}
        </div>
      </article>
    </div>

    <article class="panel arrivals-panel">
      <div class="panel-heading"><div><span class="eyebrow">Deliveries</span><h2>Upcoming deliveries</h2></div><a class="text-button" href="#deliveries">See all →</a></div>
      <div class="arrival-strip">
        ${arrivals.length ? arrivals.map(arrivalCard).join('') : emptyMini('Once you mark something Ordered or Shipped, its ETA appears here.')}
      </div>
    </article>
  `;
}

function shopPage() {
  const filtered = state.items.filter(item => {
    const q = state.filters.query.toLowerCase();
    return (state.filters.category === 'All' || item.category === state.filters.category)
      && (state.filters.status === 'All' || item.status === state.filters.status)
      && (!q || [item.title, item.vendor, item.notes, item.room_zone].join(' ').toLowerCase().includes(q));
  });
  const totals = calculateTotals(filtered);
  const analysis = currentSettings().shopping_analysis;
  return `
    <section class="link-import panel">
      <div class="link-import-copy">
        <span class="eyebrow">Quick add</span>
        <h2>Paste product links</h2>
        <p>Add one link per line. The app adds them together and, when AI is configured, fills in product details and suggests what may still be missing.</p>
      </div>
      <label class="link-input">
        <span>Product links</span>
        <textarea data-product-links rows="4" placeholder="https://www.amazon.com/dp/...&#10;https://www.etsy.com/listing/..."></textarea>
      </label>
      <button class="button primary" data-import-links>Add links + analyze</button>
      <small>${store.mode === 'supabase' ? 'AI lookup is available.' : 'Links work now. Connect Supabase and OpenAI to enable automatic lookup and recommendations.'}</small>
    </section>
    ${analysis ? shoppingAnalysisPanel(analysis) : ''}
    <div class="toolbar panel">
      <label class="search-field"><span>⌕</span><input data-shop-search placeholder="Search lamps, frames, vendors…" value="${escAttr(state.filters.query)}"></label>
      <select data-filter-category><option>All</option>${categories.map(c => `<option ${state.filters.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <select data-filter-status><option>All</option>${statuses.map(s => `<option ${state.filters.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <div class="toolbar-total"><small>Visible total</small><b>${money(totals.all)}</b></div>
    </div>
    <div class="shop-summary">
      <span><b>${filtered.length}</b> items</span><span><b>${money(totals.committed)}</b> committed</span><span><b>${money(totals.spent)}</b> delivered</span>
    </div>
    <div class="item-grid">
      ${filtered.length ? filtered.map(itemCard).join('') : `<div class="empty-state wide"><div class="empty-icon">◒</div><h2>No matching items</h2><p>Change the filters or add the first item in this category.</p><button class="button primary" data-add-item>Add item</button></div>`}
    </div>
  `;
}

function shoppingAnalysisPanel(analysis) {
  const recommendations = Array.isArray(analysis.recommendations) ? analysis.recommendations : [];
  return `
    <section class="shopping-analysis panel">
      <div class="panel-heading">
        <div><span class="eyebrow">Room check</span><h2>What to consider next</h2></div>
        <button class="text-button" data-clear-analysis>Clear</button>
      </div>
      <p class="analysis-summary">${esc(analysis.summary || '')}</p>
      <div class="recommendation-grid">
        ${recommendations.map((recommendation, index) => `
          <article class="recommendation-card">
            <span class="status-pill">${esc(recommendation.category || 'Other')}</span>
            <h3>${esc(recommendation.title || 'Suggested item')}</h3>
            <p>${esc(recommendation.reason || '')}</p>
            <div class="recommendation-actions">
              <button class="text-button" data-add-suggestion="${index}">Add to list</button>
              ${recommendation.search_query ? `<a class="text-button" href="https://www.amazon.com/s?k=${encodeURIComponent(recommendation.search_query)}" target="_blank" rel="noreferrer">Search ↗</a>` : ''}
            </div>
          </article>
        `).join('')}
      </div>
    </section>
  `;
}

function deliveriesPage() {
  const active = state.items.filter(i => ['Ordered','Shipped'].includes(i.status)).sort(byEta);
  const delivered = state.items.filter(i => i.status === 'Delivered').sort((a,b) => (b.delivered_date || '').localeCompare(a.delivered_date || '')).slice(0, 10);
  const purchased = [...active, ...delivered];
  const undated = active.filter(i => !i.eta_date);
  const dated = active.filter(i => i.eta_date);
  return `
    <div class="delivery-layout">
      <article class="panel">
        <div class="panel-heading"><div><span class="eyebrow">Live orders</span><h2>Delivery timeline</h2></div><span class="count-badge">${active.length}</span></div>
        <div class="timeline">
          ${dated.length ? dated.map((item, index) => timelineRow(item, index)).join('') : emptyMini('Nothing has an ETA yet.')}
        </div>
        ${undated.length ? `<div class="undated"><h3>Waiting on a date</h3>${undated.map(deliveryCompact).join('')}</div>` : ''}
      </article>
      <aside class="delivery-side">
        <article class="panel delivery-check-panel">
          <span class="eyebrow">Checklist</span>
          <h2>Mark items delivered</h2>
          <p>Check an item when it arrives. You can edit it from the timeline if you need to add an ETA or update the cost.</p>
          <div class="delivery-checklist">
            ${purchased.length ? purchased.map(deliveryChecklistRow).join('') : emptyMini('Ordered items will appear here.')}
          </div>
        </article>
      </aside>
    </div>
  `;
}

function inspirationPage() {
  return `
    <div class="direction-board">
      <div class="direction-copy">
        <span class="eyebrow">Design notes</span>
        <h2>What to look for</h2>
        <p>Save examples of warm low lighting, mixed frame finishes, useful plant placement, and art you connect with. Add a note explaining exactly what works in each reference.</p>
      </div>
      <div class="direction-tags"><span>Peruvian / Indigenous artists</span><span>music ephemera</span><span>amber light</span><span>dark wood</span><span>rust + olive</span><span>lush plants</span></div>
      <div class="material-swatch textile"></div><div class="material-swatch wood"></div><div class="material-swatch glow"></div>
    </div>
    <div class="masonry-grid">
      <button class="inspo-add-card" data-add-inspiration><span>＋</span><b>Add a reference</b><small>Upload a room photo or paste an image link</small></button>
      ${state.inspiration.map(inspirationCard).join('')}
    </div>
    ${state.inspiration.length === 0 ? `<div class="inspo-help panel"><b>Keep references specific.</b><p>For every image, note what you want to copy: lighting height, frame spacing, colors, pillow mix, plant placement, or room density.</p></div>` : ''}
  `;
}

function wallPage() {
  const wall = currentWall();
  return `
    <div class="wall-toolbar panel">
      <label>Wall / layout<select data-wall-select>${state.wall_layouts.map(w => `<option value="${w.id}" ${w.id === wall.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>
      <label>Width (in)<input data-wall-width type="number" min="24" max="360" value="${wall.wall_width}"></label>
      <label>Height (in)<input data-wall-height type="number" min="24" max="180" value="${wall.wall_height}"></label>
      <label>Paint<input data-wall-color type="color" value="${wall.wall_color}"></label>
      <button class="button" data-add-piece ${state.art_assets.length ? '' : 'disabled'}>Place art</button>
      <button class="button ghost" data-new-wall>+ Wall</button>
      <button class="button ghost" data-print-wall>Print / save plan</button>
    </div>
    <div class="wall-layout" data-wall-root>
      <section class="wall-workspace panel">
        <div class="wall-stage-wrap">
          <div class="wall-stage" data-wall-stage aria-label="Draggable gallery wall planner"></div>
        </div>
        <div class="wall-footnote"><span>Drag frames to move.</span><span>Use the lower-right dot to resize.</span><span>Measurements are proportional to your wall.</span></div>
      </section>
      <aside class="wall-sidebar">
        <article class="panel inspector" data-wall-inspector></article>
        <article class="panel art-library">
          <div class="panel-heading"><div><span class="eyebrow">Art library</span><h2>${state.art_assets.length} files</h2></div><button class="text-button" data-add-art>+ add</button></div>
          <div class="art-library-grid">
            ${state.art_assets.length ? state.art_assets.map(artThumb).join('') : emptyMini('Add PDFs or images, then place them on the wall.')}
          </div>
        </article>
      </aside>
    </div>
  `;
}

function printPage() {
  const shops = [
    {
      name: 'Perfect Copy & Print', badge: 'Best first stop', distance: 'Capitol Hill', address: '1807 12th Ave',
      use: 'Affordable test prints, posters, mounting, lamination, and custom large-format work up to 60 inches.',
      note: 'Local, small, woman-owned. Ask for a quote and bring one representative file first.',
      url: 'https://www.printstores.com/page/products-posters-banners'
    },
    {
      name: 'FedEx Office — Broadway E', badge: 'Fastest', distance: 'Capitol Hill', address: '700 Broadway E, Suite B',
      use: 'Same-day-ish standard, photo, mounted, or backlit posters; easy online upload and pickup.',
      note: 'Best for cheap layout tests—not the final archival centerpiece.',
      url: 'https://local.fedex.com/en-us/wa/seattle/office-5146/banners-signs-posters'
    },
    {
      name: 'BLICK Capitol Hill', badge: 'Frames + print', distance: 'Capitol Hill', address: '1600 Broadway',
      use: 'Custom printing, framing, and stretched canvas in the same place.',
      note: 'Useful when the print and frame need to be designed as one object.',
      url: 'https://www.dickblick.com/stores/washington/seattle/'
    },
    {
      name: 'Girlie Press', badge: 'Music-poster energy', distance: 'East Capitol Hill', address: '1658 21st Ave',
      use: 'Digital, offset, and letterpress printing; explicitly experienced with music posters.',
      note: 'Great for a special typographic poster, zine-like piece, or tactile limited-run look.',
      url: 'https://www.girliepress.com/our-story/'
    },
    {
      name: 'Panda Photo Lab', badge: 'Archival upgrade', distance: 'Lower Queen Anne', address: '533 Warren Ave N',
      use: 'Museum-quality giclée, archival inks, paper and canvas options.',
      note: 'Use for art you love enough to keep for years.',
      url: 'https://www.pandalab.com/'
    },
    {
      name: 'Moonphoto', badge: 'Fine-art specialist', distance: 'Phinney / Ballard', address: '6751 8th Ave NW',
      use: 'Custom archival giclée, file adjustments, paper samples, and very large formats.',
      note: 'Premium option for centerpiece work; request a quote before designing around a large size.',
      url: 'https://www.moonphotolab.com/fine-art-printing/'
    }
  ];
  return `
    <div class="print-intro panel">
      <div><span class="eyebrow">Recommended process</span><h2>Print in stages</h2></div>
      <ol class="print-steps"><li><b>Proof</b><span>Print letter-size color tests at home, work, or a quick shop.</span></li><li><b>Scale test</b><span>Print the final dimensions inexpensively and tape them up.</span></li><li><b>Final print</b><span>Use archival printing for artwork you plan to keep long term.</span></li><li><b>Frame</b><span>Keep outer frame sizes consistent; vary the art and mat openings.</span></li></ol>
    </div>
    <div class="shop-guide-grid">
      ${shops.map(shop => `
        <article class="print-shop panel">
          <div class="print-shop-head"><span class="shop-badge">${shop.badge}</span><small>${shop.distance}</small></div>
          <h2>${shop.name}</h2><p class="address">${shop.address}</p><p>${shop.use}</p><div class="shop-note">${shop.note}</div>
          <a class="button ghost" href="${shop.url}" target="_blank" rel="noreferrer">Open shop site ↗</a>
        </article>`).join('')}
    </div>
    <article class="panel print-specs">
      <div><span class="eyebrow">File checklist</span><h2>Before you pay for a print</h2></div>
      <div class="spec-grid">
        <div><b>Resolution</b><span>Aim for 300 PPI at final size; 150–200 PPI can work for larger pieces viewed from farther away.</span></div>
        <div><b>Color</b><span>Ask the printer whether they prefer sRGB, Adobe RGB, or a supplied CMYK profile.</span></div>
        <div><b>Format</b><span>Print-ready PDF or high-resolution TIFF/PNG/JPEG. Preserve the original file.</span></div>
        <div><b>Rights</b><span>Only print public-domain, licensed, purchased, or artist-authorized files. Track the source in the Art Library.</span></div>
        <div><b>Paper</b><span>Matte or lightly textured paper usually looks more intentional under glass than a glossy poster surface.</span></div>
        <div><b>Crop</b><span>Confirm border, bleed, and whether the frame mat will cover any edge details.</span></div>
      </div>
    </article>
  `;
}

function settingsPage() {
  const settings = currentSettings();
  return `
    <div class="settings-grid">
      <article class="panel settings-card">
        <span class="eyebrow">Project</span><h2>Budget and defaults</h2>
        <form data-settings-form class="form-stack">
          <label>Total living-room budget ($)<input name="budget" type="number" min="0" step="25" value="${settings.budget || 0}"></label>
          <div class="form-grid"><label>Default wall width (in)<input name="wall_width" type="number" value="${settings.wall_width || 144}"></label><label>Default wall height (in)<input name="wall_height" type="number" value="${settings.wall_height || 96}"></label></div>
          <label>Default wall color<input name="wall_color" type="color" value="${settings.wall_color || '#e7d8c7'}"></label>
          <button class="button primary" type="submit">Save defaults</button>
        </form>
      </article>
      <article class="panel settings-card">
        <span class="eyebrow">Data storage</span><h2>${store.mode === 'supabase' ? 'Supabase database connected' : 'Stored on this browser'}</h2>
        ${store.mode === 'supabase' ? `
          <p>${store.user ? `Signed in as <b>${esc(store.user.email)}</b>. Your purchases, files, wall layouts, and board sync through Supabase.` : 'Sign in with a magic link to load your private project.'}</p>
          ${store.user ? '<button class="button ghost" data-sign-out>Sign out</button>' : '<button class="button primary" data-open-signin>Sign in</button>'}
        ` : `
          <p>No cloud database is connected. Records are saved in this browser with <code>localStorage</code>, and uploaded files are saved in <code>IndexedDB</code>. Add your Supabase URL and publishable key to <code>config.js</code> to sync across devices.</p>
          <div class="code-snippet">supabaseUrl: "https://…supabase.co"<br>supabasePublishableKey: "sb_publishable_…"</div>
          <p class="small-note">Never place a Supabase secret or service-role key in this site. Use the browser-safe publishable key with Row Level Security enabled.</p>
        `}
      </article>
      <article class="panel settings-card">
        <span class="eyebrow">AI analysis</span><h2>${store.mode === 'supabase' ? 'Product analysis endpoint' : 'Requires Supabase'}</h2>
        <p>The Shopping link importer uses a Supabase Edge Function to look up products and call OpenAI. Your OpenAI API key stays in Supabase secrets and is never sent to the browser.</p>
        <p class="small-note">${store.mode === 'supabase' ? 'Deploy the included analyze-products function and set OPENAI_API_KEY in Supabase.' : 'Connect Supabase first, then deploy the included analyze-products function.'}</p>
      </article>
      <article class="panel settings-card">
        <span class="eyebrow">Backup</span><h2>Own your data</h2>
        <p>Export a JSON snapshot before major changes. Local-mode imports restore records; file blobs remain in this browser’s IndexedDB.</p>
        <div class="button-row"><button class="button" data-export>Export JSON</button>${store.mode === 'local' ? '<button class="button ghost" data-import>Import JSON</button>' : ''}</div>
        <input type="file" accept="application/json" data-import-file hidden>
      </article>
      <article class="panel settings-card danger-zone">
        <span class="eyebrow">Reset</span><h2>Start the tracker over</h2>
        <p>This resets demo records in local mode. It does not delete uploaded browser files.</p>
        <button class="button danger" data-reset-local ${store.mode === 'local' ? '' : 'disabled'}>Reset local data</button>
      </article>
    </div>
  `;
}

function authView() {
  return `<div class="auth-gate panel"><span class="eyebrow">Private project</span><h2>Sign in to open your room plan.</h2><p>Supabase is configured. Use a magic link to keep the project private and available on your devices.</p><button class="button primary" data-open-signin>Send sign-in link</button></div>`;
}

function loadingView() {
  return `<div class="loading-view"><div class="spinner"></div><h2>Loading room plan…</h2></div>`;
}

function errorView() {
  return `<div class="empty-state"><div class="empty-icon">!</div><h2>Could not load the room plan</h2><p>${esc(state.error)}</p><button class="button" data-retry>Try again</button></div>`;
}

function bindPageEvents() {
  document.querySelectorAll('[data-add-item]').forEach(el => el.addEventListener('click', () => openItemModal()));
  document.querySelectorAll('[data-edit-item]').forEach(el => el.addEventListener('click', () => openItemModal(state.items.find(i => i.id === el.dataset.editItem))));
  document.querySelectorAll('[data-delete-item]').forEach(el => el.addEventListener('click', async event => {
    event.stopPropagation();
    if (confirm('Delete this item?')) { await store.remove('items', el.dataset.deleteItem); await refreshData(); toast('Item deleted'); }
  }));
  document.querySelectorAll('[data-add-inspiration]').forEach(el => el.addEventListener('click', () => openInspirationModal()));
  document.querySelectorAll('[data-edit-inspiration]').forEach(el => el.addEventListener('click', () => openInspirationModal(state.inspiration.find(i => i.id === el.dataset.editInspiration))));
  document.querySelectorAll('[data-add-art]').forEach(el => el.addEventListener('click', () => openArtModal()));
  document.querySelectorAll('[data-edit-art]').forEach(el => el.addEventListener('click', () => openArtModal(state.art_assets.find(a => a.id === el.dataset.editArt))));
  document.querySelector('[data-add-task]')?.addEventListener('click', openTaskModal);
  document.querySelectorAll('[data-task-toggle]').forEach(el => el.addEventListener('change', async () => {
    const task = state.tasks.find(t => t.id === el.dataset.taskToggle);
    if (!task) return;
    await store.upsert('tasks', { ...task, done: el.checked });
    await refreshData();
  }));
  document.querySelectorAll('[data-delivery-toggle]').forEach(el => el.addEventListener('change', async () => {
    const item = state.items.find(current => current.id === el.dataset.deliveryToggle);
    if (!item) return;
    await store.upsert('items', {
      ...item,
      status: el.checked ? 'Delivered' : 'Ordered',
      delivered_date: el.checked ? todayDate() : null
    });
    await refreshData();
    toast(el.checked ? 'Marked delivered' : 'Moved back to ordered');
  }));
  document.querySelectorAll('[data-purchase-price]').forEach(el => {
    el.addEventListener('change', () => savePurchasePrice(el));
    el.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      savePurchasePrice(el);
    });
  });
  document.querySelector('[data-shop-search]')?.addEventListener('input', e => { state.filters.query = e.target.value; render(); focusSearchAtEnd(); });
  document.querySelector('[data-filter-category]')?.addEventListener('change', e => { state.filters.category = e.target.value; render(); });
  document.querySelector('[data-filter-status]')?.addEventListener('change', e => { state.filters.status = e.target.value; render(); });
  document.querySelector('[data-import-links]')?.addEventListener('click', importProductLinks);
  document.querySelector('[data-clear-analysis]')?.addEventListener('click', clearShoppingAnalysis);
  document.querySelectorAll('[data-add-suggestion]').forEach(button => button.addEventListener('click', () => {
    const recommendation = currentSettings().shopping_analysis?.recommendations?.[Number(button.dataset.addSuggestion)];
    if (!recommendation) return;
    openItemModal({
      title: recommendation.title,
      category: categories.includes(recommendation.category) ? recommendation.category : 'Other',
      priority: recommendation.priority || 'Medium',
      notes: recommendation.reason || '',
      status: 'Idea',
      quantity: 1
    });
  }));
  document.querySelector('[data-route-settings]')?.addEventListener('click', () => location.hash = '#settings');
  document.querySelectorAll('[data-open-signin]').forEach(el => el.addEventListener('click', openSignInModal));
  document.querySelector('[data-sign-out]')?.addEventListener('click', async () => { await store.signOut(); toast('Signed out'); });
  document.querySelector('[data-retry]')?.addEventListener('click', refreshData);
  document.querySelector('[data-settings-form]')?.addEventListener('submit', saveSettings);
  document.querySelector('[data-export]')?.addEventListener('click', exportData);
  document.querySelector('[data-import]')?.addEventListener('click', () => document.querySelector('[data-import-file]').click());
  document.querySelector('[data-import-file]')?.addEventListener('change', importData);
  document.querySelector('[data-reset-local]')?.addEventListener('click', async () => {
    if (confirm('Reset all local tracker records to the starter project?')) { store.resetLocal(); await refreshData(); toast('Local project reset'); }
  });
}

function initWallStudio() {
  const root = document.querySelector('[data-wall-root]');
  if (!root) return;
  const wall = currentWall();
  state.wallStudio = createWallStudio({
    root, wall, assets: state.art_assets, previews: state.previews,
    onChange: debounce(async updated => { await store.upsert('wall_layouts', updated); }, 350)
  });
  document.querySelector('[data-add-piece]')?.addEventListener('click', openPlaceArtModal);
  document.querySelector('[data-new-wall]')?.addEventListener('click', openNewWallModal);
  document.querySelector('[data-print-wall]')?.addEventListener('click', () => window.print());
  document.querySelector('[data-wall-select]')?.addEventListener('change', event => {
    state.activeWallId = event.target.value;
    localStorage.setItem('roommuse:active-wall', state.activeWallId);
    render();
  });
  const fields = [
    ['[data-wall-width]', 'wall_width', true],
    ['[data-wall-height]', 'wall_height', true], ['[data-wall-color]', 'wall_color', false]
  ];
  fields.forEach(([selector, key, numeric]) => document.querySelector(selector)?.addEventListener('change', async event => {
    wall[key] = numeric ? Number(event.target.value) : event.target.value;
    await store.upsert('wall_layouts', wall);
    render();
  }));
}

function openItemModal(item = {}) {
  openModal(`
    <form class="modal-form" data-item-form>
      ${modalHeader(item.id ? 'Edit item' : 'Add item', 'Save the product details, cost, and order status.')}
      <input type="hidden" name="id" value="${item.id || ''}">
      <input type="hidden" name="existing_file_path" value="${item.file_path || ''}">
      <input type="hidden" name="existing_file_type" value="${item.file_type || ''}">
      <label class="span-2">Name<input required name="title" placeholder="Mushroom table lamp" value="${escAttr(item.title || '')}"></label>
      <label>Category<select name="category">${categories.map(v => option(v, item.category || 'Lighting')).join('')}</select></label>
      <label>Status<select name="status">${statuses.map(v => option(v, item.status || 'Idea')).join('')}</select></label>
      <label>Priority<select name="priority">${priorities.map(v => option(v, item.priority || 'Medium')).join('')}</select></label>
      <label>Room zone<input name="room_zone" placeholder="Sofa wall" value="${escAttr(item.room_zone || '')}"></label>
      <label>Vendor<input name="vendor" placeholder="Etsy, IKEA, local artist…" value="${escAttr(item.vendor || '')}"></label>
      <label>Product link<input name="url" type="url" placeholder="https://" value="${escAttr(item.url || '')}"></label>
      <label class="span-2">Image link<input name="image_url" type="url" placeholder="Optional direct product image URL" value="${escAttr(item.image_url || '')}"></label>
      <label class="span-2 file-drop">Or upload a product photo / screenshot<input name="file" type="file" accept="image/*"><span>${item.file_path ? 'Replace current image' : 'Useful for Amazon, vintage listings, and local finds'}</span></label>
      <label>Quantity<input name="quantity" type="number" min="1" step="1" value="${item.quantity || 1}"></label>
      <label>Unit price ($)<input name="unit_price" type="number" min="0" step="0.01" value="${item.unit_price || 0}"></label>
      <label>Tax ($)<input name="tax" type="number" min="0" step="0.01" value="${item.tax || 0}"></label>
      <label>Shipping ($)<input name="shipping" type="number" min="0" step="0.01" value="${item.shipping || 0}"></label>
      <label>Ordered<input name="order_date" type="date" value="${item.order_date || ''}"></label>
      <label>ETA<input name="eta_date" type="date" value="${item.eta_date || ''}"></label>
      <label>Delivered<input name="delivered_date" type="date" value="${item.delivered_date || ''}"></label>
      <label>Dimensions<input name="dimensions" placeholder="18 × 24 in" value="${escAttr(item.dimensions || '')}"></label>
      <label class="span-2">Notes<textarea name="notes" rows="4" placeholder="Why it belongs, alternatives, bulb requirements, return deadline…">${esc(item.notes || '')}</textarea></label>
      ${modalFooter(item.id ? '<button type="button" class="button danger left" data-modal-delete-item>Delete</button>' : '')}
    </form>
  `);
  modal.querySelector('[data-item-form]').addEventListener('submit', submitItem);
  modal.querySelector('[data-modal-delete-item]')?.addEventListener('click', async () => {
    if (confirm('Delete this item?')) { await store.remove('items', item.id); modal.close(); await refreshData(); toast('Item deleted'); }
  });
}

function openInspirationModal(card = {}) {
  openModal(`
    <form class="modal-form" data-inspiration-form>
      ${modalHeader(card.id ? 'Edit inspiration' : 'Add inspiration', 'Capture exactly what this reference teaches you.')}
      <input type="hidden" name="id" value="${card.id || ''}">
      <input type="hidden" name="existing_file_path" value="${card.file_path || ''}">
      <input type="hidden" name="existing_file_type" value="${card.file_type || ''}">
      <label class="span-2">Title<input required name="title" placeholder="Layered gallery wall with low lamps" value="${escAttr(card.title || '')}"></label>
      <label class="span-2">Image or page link<input name="source_url" type="url" placeholder="https://…" value="${escAttr(card.source_url || card.image_url || '')}"></label>
      <label class="span-2 file-drop">Upload image<input name="file" type="file" accept="image/*"><span>Choose a room screenshot or photo</span></label>
      <label class="span-2">What I am taking from it<textarea required name="notes" rows="4" placeholder="The lamps sit below eye level, frames are only 2–3 inches apart, and the olive pillow connects to the plants.">${esc(card.notes || '')}</textarea></label>
      <label class="span-2">Tags<input name="tags" placeholder="lighting, gallery wall, rust, plants" value="${escAttr((card.tags || []).join(', '))}"></label>
      ${modalFooter(card.id ? '<button type="button" class="button danger left" data-delete-inspiration>Delete</button>' : '')}
    </form>
  `);
  modal.querySelector('[data-inspiration-form]').addEventListener('submit', submitInspiration);
  modal.querySelector('[data-delete-inspiration]')?.addEventListener('click', async () => {
    if (confirm('Delete this inspiration card?')) { await store.remove('inspiration', card.id); modal.close(); await refreshData(); }
  });
}

function openArtModal(asset = {}) {
  openModal(`
    <form class="modal-form" data-art-form>
      ${modalHeader(asset.id ? 'Edit art file' : 'Add art or poster file', 'Upload a PDF/image, track print rights, then test it on the wall.')}
      <input type="hidden" name="id" value="${asset.id || ''}">
      <input type="hidden" name="existing_file_path" value="${asset.file_path || ''}">
      <input type="hidden" name="existing_file_type" value="${asset.file_type || ''}">
      <label class="span-2">Title<input required name="title" placeholder="Chabuca Granda concert poster" value="${escAttr(asset.title || '')}"></label>
      <label>Artist / source<input name="artist" placeholder="Artist name or archive" value="${escAttr(asset.artist || '')}"></label>
      <label>Print status<select name="print_status">${artStatuses.map(v => option(v, asset.print_status || 'Considering')).join('')}</select></label>
      <label class="span-2">Source or license link<input name="source_url" type="url" placeholder="Where you bought or licensed the file" value="${escAttr(asset.source_url || '')}"></label>
      <label class="span-2">Direct image/PDF URL<input name="image_url" type="url" placeholder="Optional direct file URL when you are not uploading" value="${escAttr(asset.image_url || '')}"></label>
      <label class="span-2 file-drop">PDF or image<input name="file" type="file" accept="application/pdf,image/*"><span>${asset.file_path ? 'Replace current file' : 'Choose a high-resolution PDF or image'}</span></label>
      <label>Print width (in)<input name="print_width" type="number" min="1" step="0.25" value="${asset.print_width || 18}"></label>
      <label>Print height (in)<input name="print_height" type="number" min="1" step="0.25" value="${asset.print_height || 24}"></label>
      <label>Print shop<input name="print_shop" placeholder="Perfect Copy & Print" value="${escAttr(asset.print_shop || '')}"></label>
      <label>Print cost ($)<input name="print_cost" type="number" min="0" step="0.01" value="${asset.print_cost || 0}"></label>
      <label class="span-2">Rights / production notes<textarea name="rights_notes" rows="4" placeholder="Purchased digital-download license; matte paper; leave a 1-inch white border.">${esc(asset.rights_notes || '')}</textarea></label>
      ${modalFooter(asset.id ? '<button type="button" class="button danger left" data-delete-art>Delete</button>' : '')}
    </form>
  `);
  modal.querySelector('[data-art-form]').addEventListener('submit', submitArt);
  modal.querySelector('[data-delete-art]')?.addEventListener('click', async () => {
    if (confirm('Delete this art file record?')) { await store.remove('art_assets', asset.id); modal.close(); await refreshData(); }
  });
}

function openTaskModal() {
  openModal(`
    <form class="modal-form compact-modal" data-task-form>
      ${modalHeader('Add a physical next step', 'Keep it small enough to finish in one sitting.')}
      <label class="span-2">Task<input required name="title" placeholder="Measure the space beside the sofa"></label>
      <label>Phase<select name="phase">${['Measure','Direction','Source','Order','Print','Install','Style'].map(v => option(v, 'Measure')).join('')}</select></label>
      <label>Due date<input name="due_date" type="date"></label>
      ${modalFooter()}
    </form>`);
  modal.querySelector('[data-task-form]').addEventListener('submit', async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    await store.upsert('tasks', { ...data, done: false });
    modal.close(); await refreshData(); toast('Task added');
  });
}

function openSignInModal() {
  openModal(`
    <form class="modal-form compact-modal" data-signin-form>
      ${modalHeader('Open your private room', 'We will email you a one-click magic link.')}
      <label class="span-2">Email<input required name="email" type="email" autocomplete="email" placeholder="you@example.com"></label>
      ${modalFooter('', 'Send magic link')}
    </form>`);
  modal.querySelector('[data-signin-form]').addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('[type=submit]');
    button.disabled = true; button.textContent = 'Sending…';
    try { await store.signIn(new FormData(event.currentTarget).get('email')); modal.close(); toast('Check your email for the sign-in link'); }
    catch (error) { button.disabled = false; button.textContent = 'Send magic link'; toast(error.message, true); }
  });
}

function openNewWallModal() {
  const settings = currentSettings();
  openModal(`
    <form class="modal-form compact-modal" data-new-wall-form>
      ${modalHeader('Add another wall', 'Use separate layouts for the sofa wall, TV wall, or reading corner.')}
      <label class="span-2">Name<input required name="name" placeholder="TV wall"></label>
      <label>Width (in)<input required name="wall_width" type="number" min="24" max="360" value="${settings.wall_width || 144}"></label>
      <label>Height (in)<input required name="wall_height" type="number" min="24" max="180" value="${settings.wall_height || 96}"></label>
      <label class="span-2">Paint color<input name="wall_color" type="color" value="${settings.wall_color || '#e7d8c7'}"></label>
      ${modalFooter()}
    </form>`);
  modal.querySelector('[data-new-wall-form]').addEventListener('submit', async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.wall_width = Number(data.wall_width);
    data.wall_height = Number(data.wall_height);
    data.layout = [];
    const saved = await store.upsert('wall_layouts', data);
    state.activeWallId = saved.id;
    localStorage.setItem('roommuse:active-wall', saved.id);
    modal.close(); await refreshData(); toast('New wall added');
  });
}

function openPlaceArtModal() {
  if (!state.art_assets.length) { openArtModal(); return; }
  openModal(`
    <div class="modal-form place-art-modal">
      ${modalHeader('Place art on the wall', 'Choose a file; you can resize and recolor the frame next.')}
      <div class="place-art-grid">
        ${state.art_assets.map(asset => `<button class="place-art-choice" data-place-asset="${asset.id}">${artImage(asset)}<b>${esc(asset.title)}</b><small>${asset.print_width || 18} × ${asset.print_height || 24} in</small></button>`).join('')}
      </div>
      <div class="modal-actions"><button class="button ghost" data-close-modal>Cancel</button></div>
    </div>`);
  modal.querySelectorAll('[data-place-asset]').forEach(button => button.addEventListener('click', async () => {
    const asset = state.art_assets.find(a => a.id === button.dataset.placeAsset);
    const wall = currentWall();
    const w = Number(asset.print_width || 18), h = Number(asset.print_height || 24);
    wall.layout.push({
      id: crypto.randomUUID(), asset_id: asset.id,
      x: Math.max(0, (wall.wall_width - w) / 2), y: Math.max(0, (wall.wall_height - h) / 2),
      w, h, frameColor: '#29251f', matColor: '#f4eee5', matWidth: 1.5, rotation: 0
    });
    await store.upsert('wall_layouts', wall);
    modal.close(); await refreshData(); toast('Art placed on wall');
  }));
}

async function importProductLinks() {
  const input = document.querySelector('[data-product-links]');
  const button = document.querySelector('[data-import-links]');
  const urls = parseProductLinks(input?.value || '');
  if (!urls.length) {
    toast('Paste at least one valid product link', true);
    return;
  }

  button.disabled = true;
  button.textContent = store.mode === 'supabase' ? 'Looking up products…' : 'Adding links…';
  let result = null;
  let analysisError = null;

  if (store.mode === 'supabase') {
    try {
      result = await store.analyzeProducts(urls, state.items);
    } catch (error) {
      analysisError = error;
      console.error(error);
    }
  }

  const products = urls.map(url => {
    const analyzed = result?.products?.find(product => sameProductUrl(url, product.url) || sameProductUrl(url, product.asin));
    return analyzed ? { ...analyzed, analyzed: true } : { ...productFromUrl(url), analyzed: false };
  });
  for (const product of products) {
    const sourceUrl = product.url || urls.find(url => sameProductUrl(url, product.asin)) || '';
    const existing = state.items.find(item => sameProductUrl(item.url, sourceUrl) || sameProductUrl(item.url, product.asin));
    const category = categories.includes(product.category) ? product.category : (existing?.category || 'Other');
    const record = {
      ...existing,
      title: product.analyzed
        ? (product.title || existing?.title || productFromUrl(sourceUrl).title)
        : (existing?.title || product.title),
      category,
      vendor: product.vendor || existing?.vendor || vendorFromUrl(sourceUrl),
      url: canonicalProductUrl(sourceUrl),
      image_url: product.image_url || existing?.image_url || '',
      status: existing?.status || 'Idea',
      priority: existing?.priority || 'Medium',
      quantity: existing?.quantity || 1,
      unit_price: Number(existing?.unit_price || (product.analyzed ? product.price : 0) || 0),
      tax: Number(existing?.tax || 0),
      shipping: Number(existing?.shipping || 0),
      room_zone: existing?.room_zone || '',
      dimensions: product.dimensions || existing?.dimensions || '',
      notes: product.analyzed
        ? (product.notes || existing?.notes || 'Imported from a product link.')
        : (existing?.notes || product.notes)
    };
    if (!record.id) delete record.id;
    await store.upsert('items', record);
  }

  if (result?.analysis) await saveShoppingAnalysis(result.analysis);
  input.value = '';
  await refreshData();

  if (analysisError) toast(`Links added, but AI analysis failed: ${analysisError.message}`, true);
  else if (store.mode === 'local') toast(`${urls.length} links added. Connect AI in Settings for automatic analysis.`);
  else toast(`${urls.length} links added and analyzed`);
}

async function clearShoppingAnalysis() {
  await saveShoppingAnalysis(null);
  await refreshData();
  toast('Analysis cleared');
}

async function savePurchasePrice(input) {
  const item = state.items.find(current => current.id === input.dataset.purchasePrice);
  if (!item) return;
  await store.upsert('items', { ...item, unit_price: Number(input.value || 0) });
  await refreshData();
  toast('Paid price saved and budget updated');
}

async function saveShoppingAnalysis(analysis) {
  const existing = currentSettings();
  const id = existing?.id || (store.mode === 'local' ? 'settings' : crypto.randomUUID());
  await store.upsert('settings', {
    ...existing,
    id,
    shopping_analysis: analysis,
    shopping_analysis_updated_at: analysis ? new Date().toISOString() : null
  });
}

function parseProductLinks(value) {
  const candidates = String(value).split(/\s+/).map(part => part.trim()).filter(Boolean);
  return [...new Set(candidates.map(canonicalProductUrl).filter(Boolean))].slice(0, 12);
}

function canonicalProductUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    const asin = extractAsin(url.toString());
    if (asin && /(^|\.)amazon\./i.test(url.hostname)) return `https://www.amazon.com/dp/${asin}`;
    const temuGoodsId = extractTemuGoodsId(url.toString());
    if (temuGoodsId && /(^|\.)temu\./i.test(url.hostname)) return `https://www.temu.com/goods.html?goods_id=${temuGoodsId}`;
    url.hash = '';
    ['ref', 'tag', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach(key => url.searchParams.delete(key));
    return url.toString();
  } catch {
    return '';
  }
}

function extractAsin(value) {
  return String(value || '').match(/(?:\/dp\/|\/gp\/(?:aw\/d|product)\/|[?&]asin=)([A-Z0-9]{10})/i)?.[1]?.toUpperCase() || '';
}

function extractTemuGoodsId(value) {
  return String(value || '').match(/(?:[?&]goods_id=|\/[^/?#]*-g-)(\d+)/i)?.[1] || '';
}

function sameProductUrl(left, right) {
  if (!left || !right) return false;
  const leftAsin = extractAsin(left);
  const rightAsin = extractAsin(right);
  if (leftAsin && rightAsin) return leftAsin === rightAsin;
  if (leftAsin && String(right).toUpperCase() === leftAsin) return true;
  if (rightAsin && String(left).toUpperCase() === rightAsin) return true;
  return canonicalProductUrl(left) === canonicalProductUrl(right);
}

function productFromUrl(url) {
  const asin = extractAsin(url);
  const temuGoodsId = extractTemuGoodsId(url);
  return {
    url: canonicalProductUrl(url),
    asin,
    title: asin ? `Amazon item ${asin}` : (temuGoodsId ? `Temu item ${temuGoodsId}` : `Product from ${vendorFromUrl(url)}`),
    vendor: vendorFromUrl(url),
    category: 'Other',
    price: 0,
    image_url: '',
    dimensions: '',
    notes: 'Imported from a product link. Run AI analysis to fill in the product details.'
  };
}

function vendorFromUrl(value) {
  try {
    const host = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.replace(/^www\./, '');
    if (/amazon\./i.test(host)) return 'Amazon';
    if (/etsy\./i.test(host)) return 'Etsy';
    return host.split('.')[0].replace(/(^|\s)\S/g, char => char.toUpperCase());
  } catch {
    return 'Online';
  }
}

async function submitItem(event) {
  event.preventDefault();
  const fd = new FormData(event.currentTarget);
  const data = Object.fromEntries(fd);
  const file = fd.get('file');
  ['quantity','unit_price','tax','shipping'].forEach(k => data[k] = Number(data[k] || 0));
  data.file_path = data.existing_file_path || '';
  data.file_type = data.existing_file_type || '';
  delete data.existing_file_path; delete data.existing_file_type; delete data.file;
  if (file?.size) Object.assign(data, await store.saveFile(file, 'items'));
  if (!data.id) delete data.id;
  await store.upsert('items', data);
  modal.close(); await refreshData(); toast('Item saved');
}

async function submitInspiration(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const fd = new FormData(form);
  const data = Object.fromEntries(fd);
  const file = fd.get('file');
  data.tags = String(data.tags || '').split(',').map(v => v.trim()).filter(Boolean);
  data.file_path = data.existing_file_path || '';
  data.file_type = data.existing_file_type || '';
  delete data.existing_file_path; delete data.existing_file_type; delete data.file;
  if (file?.size) Object.assign(data, await store.saveFile(file, 'inspiration'));
  if (!data.id) delete data.id;
  await store.upsert('inspiration', data);
  modal.close(); await refreshData(); toast('Inspiration saved');
}

async function submitArt(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const fd = new FormData(form);
  const data = Object.fromEntries(fd);
  const file = fd.get('file');
  ['print_width','print_height','print_cost'].forEach(k => data[k] = Number(data[k] || 0));
  data.file_path = data.existing_file_path || '';
  data.file_type = data.existing_file_type || '';
  delete data.existing_file_path; delete data.existing_file_type; delete data.file;
  if (file?.size) Object.assign(data, await store.saveFile(file, 'art'));
  if (!data.id) delete data.id;
  await store.upsert('art_assets', data);
  modal.close(); await refreshData(); toast('Art file saved');
}

async function saveSettings(event) {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  ['budget','wall_width','wall_height'].forEach(k => data[k] = Number(data[k] || 0));
  const existing = state.settings[0];
  const id = existing?.id || (store.mode === 'local' ? 'settings' : crypto.randomUUID());
  await store.upsert('settings', { ...currentSettings(), ...data, id });
  await refreshData(); toast('Settings saved');
}

async function exportData() {
  const data = await store.exportData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `living-room-plan-backup-${new Date().toISOString().slice(0,10)}.json`;
  a.click(); URL.revokeObjectURL(a.href); toast('Backup downloaded');
}

async function importData(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try { await store.importLocal(JSON.parse(await file.text())); await refreshData(); toast('Backup imported'); }
  catch (error) { toast(error.message, true); }
}

function openModal(content) {
  modal.innerHTML = content;
  modal.querySelectorAll('[data-close-modal]').forEach(el => el.addEventListener('click', () => modal.close()));
  modal.addEventListener('click', event => { if (event.target === modal) modal.close(); }, { once: true });
  modal.showModal();
}

function modalHeader(title, subtitle) {
  return `<div class="modal-heading span-2"><div><span class="eyebrow">Room plan</span><h2>${title}</h2><p>${subtitle}</p></div><button type="button" class="icon-button" data-close-modal>×</button></div>`;
}
function modalFooter(left = '', submit = 'Save') {
  return `<div class="modal-actions span-2">${left}<span class="action-spacer"></span><button type="button" class="button ghost" data-close-modal>Cancel</button><button type="submit" class="button primary">${submit}</button></div>`;
}

function itemCard(item) {
  const preview = state.itemPreviews[item.id] || item.image_url;
  const image = preview ? `<img src="${escAttr(preview)}" alt="">` : `<div class="item-image-placeholder ${slug(item.category)}"><span>${categoryIcon(item.category)}</span></div>`;
  return `<article class="item-card panel" data-edit-item="${item.id}">
    <div class="item-image">${image}<span class="status-pill ${slug(item.status)}">${esc(item.status)}</span></div>
    <div class="item-body"><div class="item-title-row"><div><small>${esc(item.category)} · ${esc(item.room_zone || 'No zone')}</small><h2>${esc(item.title)}</h2></div><button class="icon-button subtle" data-delete-item="${item.id}">×</button></div>
    <div class="item-meta"><span>${esc(item.vendor || 'Vendor TBD')}</span><b>${money(itemTotal(item))}</b></div>
    ${item.eta_date && ['Ordered','Shipped'].includes(item.status) ? `<div class="eta-line"><span>ETA</span><b>${friendlyDate(item.eta_date)}</b></div>` : ''}
    <div class="item-footer"><span class="priority ${slug(item.priority)}">${esc(item.priority)} priority</span>${item.url ? `<a href="${escAttr(item.url)}" target="_blank" rel="noreferrer" onclick="event.stopPropagation()">Open link ↗</a>` : '<span></span>'}</div></div>
  </article>`;
}

function inspirationCard(card) {
  const image = state.inspirationPreviews[card.id];
  return `<article class="inspo-card" data-edit-inspiration="${card.id}">
    <div class="inspo-image">${image ? `<img src="${image}" alt="${escAttr(card.title)}">` : '<div class="inspo-placeholder">✦</div>'}<span>edit</span></div>
    <div class="inspo-copy"><h2>${esc(card.title)}</h2><p>${esc(card.notes)}</p><div class="tag-row">${(card.tags || []).map(t => `<span>${esc(t)}</span>`).join('')}</div></div>
  </article>`;
}

function artThumb(asset) {
  return `<button class="art-thumb" data-edit-art="${asset.id}">${artImage(asset)}<span><b>${esc(asset.title)}</b><small>${asset.print_width || '?'} × ${asset.print_height || '?'} · ${esc(asset.print_status || 'Considering')}</small></span></button>`;
}
function artImage(asset) {
  const preview = state.previews[asset.id];
  return preview ? `<div class="art-thumb-image"><img src="${preview}" alt=""></div>` : `<div class="art-thumb-image placeholder"><b>PDF</b></div>`;
}

function taskRow(task) {
  return `<label class="task-row"><input type="checkbox" data-task-toggle="${task.id}" ${task.done ? 'checked' : ''}><span class="custom-check"></span><span><b>${esc(task.title)}</b><small>${esc(task.phase || 'Project')}${task.due_date ? ` · ${friendlyDate(task.due_date)}` : ''}</small></span></label>`;
}
function arrivalCard(item) {
  return `<button class="arrival-card" data-edit-item="${item.id}"><span class="arrival-date">${item.eta_date ? monthDay(item.eta_date) : 'TBD'}</span><span><b>${esc(item.title)}</b><small>${esc(item.status)} · ${esc(item.vendor || 'Vendor')}</small></span></button>`;
}
function timelineRow(item, index) {
  return `<button class="timeline-row" data-edit-item="${item.id}"><span class="timeline-marker ${slug(item.status)}">${index + 1}</span><span class="timeline-date"><b>${monthDay(item.eta_date)}</b><small>${year(item.eta_date)}</small></span><span class="timeline-copy"><b>${esc(item.title)}</b><small>${esc(item.vendor || 'Vendor TBD')} · ${money(itemTotal(item))}</small></span><span class="status-pill ${slug(item.status)}">${esc(item.status)}</span></button>`;
}
function deliveryCompact(item) {
  return `<button class="delivery-compact" data-edit-item="${item.id}"><span class="category-orb ${slug(item.category)}">${item.category?.[0] || '?'}</span><span><b>${esc(item.title)}</b><small>${item.eta_date ? friendlyDate(item.eta_date) : esc(item.status)}</small></span><span>→</span></button>`;
}
function deliveryChecklistRow(item) {
  const isDelivered = item.status === 'Delivered';
  const detail = isDelivered && item.delivered_date ? `Delivered ${friendlyDate(item.delivered_date)}` : item.status;
  return `<div class="delivery-check-row">
    <label class="delivery-check-main"><input type="checkbox" data-delivery-toggle="${item.id}" ${isDelivered ? 'checked' : ''}><span class="custom-check"></span><span><b>${esc(item.title)}</b><small>${esc(detail)}</small></span></label>
    <label class="delivery-price"><span>Paid</span><span class="price-input"><b>$</b><input type="number" min="0" step="0.01" inputmode="decimal" data-purchase-price="${item.id}" value="${Number(item.unit_price || 0) || ''}" placeholder="0.00"></span></label>
  </div>`;
}

function metric(label, value, note, icon) {
  return `<article class="metric-card panel"><div class="metric-icon">${icon}</div><span>${label}</span><b>${value}</b><small>${note}</small></article>`;
}
function emptyMini(text) { return `<div class="empty-mini">${text}</div>`; }
function categoryIcon(category) { return ({Art:'▣',Frames:'□',Lighting:'☼',Textiles:'≈',Plants:'⌇',Furniture:'▰',Hardware:'⌘',Printing:'P',Other:'✦'})[category] || '✦'; }
function option(value, selected) { return `<option ${value === selected ? 'selected' : ''}>${value}</option>`; }
function currentSettings() { return state.settings[0] || { id: 'settings', budget: 1800, wall_width: 144, wall_height: 96, wall_color: '#e7d8c7' }; }
function todayDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function currentWall() {
  if (state.wall_layouts.length) {
    let wall = state.wall_layouts.find(w => w.id === state.activeWallId) || state.wall_layouts[0];
    wall.layout ||= [];
    state.activeWallId = wall.id;
    localStorage.setItem('roommuse:active-wall', wall.id);
    return wall;
  }
  const s = currentSettings();
  const wall = { id: crypto.randomUUID(), name: 'Main sofa wall', wall_width: s.wall_width || 144, wall_height: s.wall_height || 96, wall_color: s.wall_color || '#e7d8c7', layout: [] };
  state.wall_layouts = [wall];
  state.activeWallId = wall.id;
  localStorage.setItem('roommuse:active-wall', wall.id);
  store.upsert('wall_layouts', wall).catch(console.error);
  return wall;
}
function calculateTotals(items = state.items) {
  const all = items.reduce((sum, i) => sum + itemTotal(i), 0);
  const committed = items.filter(i => ['Ordered','Shipped','Delivered'].includes(i.status)).reduce((sum, i) => sum + itemTotal(i), 0);
  const spent = items.filter(i => i.status === 'Delivered').reduce((sum, i) => sum + itemTotal(i), 0);
  return { all, committed, spent };
}
function itemTotal(item) { return (Number(item.quantity || 1) * Number(item.unit_price || 0)) + Number(item.tax || 0) + Number(item.shipping || 0); }
function money(value) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: value % 1 ? 2 : 0 }).format(Number(value || 0)); }
function friendlyDate(value) { if (!value) return 'TBD'; return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${value}T12:00:00`)); }
function monthDay(value) { if (!value) return 'TBD'; return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`)); }
function year(value) { return value?.slice(0, 4) || ''; }
function byEta(a,b) { return (a.eta_date || '9999').localeCompare(b.eta_date || '9999'); }
function routeFromHash() { const route = location.hash.replace('#','') || 'dashboard'; return nav.some(([id]) => id === route) ? route : 'dashboard'; }
function slug(value = '') { return String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-'); }
function esc(value = '') { return String(value).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }
function escAttr(value = '') { return esc(value).replace(/`/g, '&#96;'); }
function debounce(fn, wait) { let timer; return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), wait); }; }
function focusSearchAtEnd() { const input = document.querySelector('[data-shop-search]'); if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } }
function toast(message, error = false) { toastEl.textContent = message; toastEl.className = `toast show ${error ? 'error' : ''}`; setTimeout(() => toastEl.className = 'toast', 2600); }
