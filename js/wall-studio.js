let pdfModulePromise;

async function loadPdfModule() {
  if (!pdfModulePromise) {
    pdfModulePromise = import('https://unpkg.com/pdfjs-dist@4.10.38/build/pdf.mjs').then(mod => {
      mod.GlobalWorkerOptions.workerSrc = 'https://unpkg.com/pdfjs-dist@4.10.38/build/pdf.worker.mjs';
      return mod;
    });
  }
  return pdfModulePromise;
}

export async function filePreviewUrl(asset, resolveFile) {
  const src = asset.image_url || await resolveFile(asset.file_path) || asset.source_url;
  if (!src) return '';
  const isPdf = (asset.file_type || '').includes('pdf') || /\.pdf($|\?)/i.test(src);
  if (!isPdf) return src;

  try {
    const pdfjs = await loadPdfModule();
    const pdf = await pdfjs.getDocument(src).promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1.25 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL('image/jpeg', 0.9);
  } catch (error) {
    console.warn('Could not render PDF thumbnail', error);
    return '';
  }
}

export function createWallStudio({ root, wall, assets, previews, onChange }) {
  const stage = root.querySelector('[data-wall-stage]');
  const inspector = root.querySelector('[data-wall-inspector]');
  let selectedId = null;
  let pointerState = null;

  function selectedPiece() {
    return wall.layout.find(piece => piece.id === selectedId);
  }

  function assetFor(piece) {
    return assets.find(asset => asset.id === piece.asset_id) || {};
  }

  function renderInspector() {
    const piece = selectedPiece();
    if (!piece) {
      inspector.innerHTML = '<div class="empty-mini">Select a frame to edit its size, mat, color, or rotation.</div>';
      return;
    }
    const asset = assetFor(piece);
    inspector.innerHTML = `
      <div class="inspector-head">
        <div>
          <span class="eyebrow">Selected art</span>
          <h3>${escapeHtml(asset.title || 'Untitled art')}</h3>
        </div>
        <button class="icon-button danger" data-remove-piece title="Remove from wall">×</button>
      </div>
      <div class="form-grid compact">
        <label>Width (in)<input data-piece-field="w" type="number" min="4" max="72" step="0.5" value="${formatInches(piece.w)}"></label>
        <label>Height (in)<input data-piece-field="h" type="number" min="4" max="72" step="0.5" value="${formatInches(piece.h)}"></label>
        <label>Frame<input data-piece-field="frameColor" type="color" value="${piece.frameColor || '#2b2926'}"></label>
        <label>Mat<input data-piece-field="matColor" type="color" value="${piece.matColor || '#f3eee6'}"></label>
        <label>Mat width (in)<input data-piece-field="matWidth" type="number" min="0" max="6" step="0.25" value="${piece.matWidth || 0}"></label>
        <label>Rotation<input data-piece-field="rotation" type="number" min="-12" max="12" step="1" value="${piece.rotation || 0}"></label>
      </div>
      <div class="frame-presets">
        <span class="field-label">Quick frames</span>
        ${['#27231f','#9f6b3f','#d8c5a6','#7b2f2a','#4c5f49','#f0eadf'].map(color => `<button class="frame-chip" style="--chip:${color}" data-frame-color="${color}" aria-label="Use ${color} frame"></button>`).join('')}
      </div>
    `;
  }

  function renderStage() {
    stage.style.aspectRatio = `${wall.wall_width} / ${wall.wall_height}`;
    stage.style.background = wall.wall_color;
    stage.innerHTML = `
      <div class="wall-measure top">${wall.wall_width} in</div>
      <div class="wall-measure side">${wall.wall_height} in</div>
      <div class="wall-floor"></div>
      ${wall.layout.map(piece => {
        const asset = assetFor(piece);
        const preview = previews[asset.id] || asset.image_url || '';
        const mat = Math.max(0, Number(piece.matWidth || 0));
        const selected = piece.id === selectedId ? ' selected' : '';
        return `
          <div class="wall-piece${selected}" data-piece-id="${piece.id}"
            style="left:${(piece.x / wall.wall_width) * 100}%;top:${(piece.y / wall.wall_height) * 100}%;width:${(piece.w / wall.wall_width) * 100}%;height:${(piece.h / wall.wall_height) * 100}%;transform:rotate(${piece.rotation || 0}deg);--frame:${piece.frameColor || '#27231f'};--mat:${piece.matColor || '#f4eee5'};--mat-width:${Math.min(18, mat * 3)}px">
            <div class="wall-piece-inner">
              ${preview ? `<img src="${preview}" alt="${escapeAttr(asset.title || 'Artwork')}">` : `<div class="pdf-placeholder"><b>PDF</b><span>${escapeHtml(asset.title || 'Artwork')}</span></div>`}
            </div>
            <button class="resize-handle" data-resize-piece aria-label="Resize artwork"></button>
            <span class="piece-label">${formatInches(piece.w)} × ${formatInches(piece.h)}</span>
          </div>
        `;
      }).join('')}
    `;
  }

  function commit() {
    wall.updated_at = new Date().toISOString();
    onChange(structuredClone(wall));
  }

  function rerender() {
    renderStage();
    renderInspector();
  }

  root.addEventListener('click', event => {
    const pieceEl = event.target.closest('[data-piece-id]');
    if (pieceEl && !event.target.closest('[data-resize-piece]')) {
      selectedId = pieceEl.dataset.pieceId;
      rerender();
      return;
    }
    if (event.target.closest('[data-remove-piece]')) {
      wall.layout = wall.layout.filter(piece => piece.id !== selectedId);
      selectedId = null;
      rerender();
      commit();
      return;
    }
    const chip = event.target.closest('[data-frame-color]');
    if (chip && selectedPiece()) {
      selectedPiece().frameColor = chip.dataset.frameColor;
      rerender();
      commit();
    }
  });

  root.addEventListener('input', event => {
    const field = event.target.dataset.pieceField;
    const piece = selectedPiece();
    if (!field || !piece) return;
    const numeric = ['w','h','matWidth','rotation'].includes(field);
    piece[field] = numeric ? Number(event.target.value) : event.target.value;
    piece.w = Math.min(piece.w, wall.wall_width - piece.x);
    piece.h = Math.min(piece.h, wall.wall_height - piece.y);
    renderStage();
    commit();
  });

  stage.addEventListener('pointerdown', event => {
    const pieceEl = event.target.closest('[data-piece-id]');
    if (!pieceEl) return;
    const piece = wall.layout.find(p => p.id === pieceEl.dataset.pieceId);
    if (!piece) return;
    selectedId = piece.id;
    const rect = stage.getBoundingClientRect();
    pointerState = {
      mode: event.target.closest('[data-resize-piece]') ? 'resize' : 'move',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      original: { x: piece.x, y: piece.y, w: piece.w, h: piece.h },
      scaleX: wall.wall_width / rect.width,
      scaleY: wall.wall_height / rect.height,
      pieceEl
    };
    stage.setPointerCapture(event.pointerId);
    renderInspector();
  });

  stage.addEventListener('pointermove', event => {
    if (!pointerState || event.pointerId !== pointerState.pointerId) return;
    const piece = selectedPiece();
    if (!piece) return;
    const dx = (event.clientX - pointerState.startX) * pointerState.scaleX;
    const dy = (event.clientY - pointerState.startY) * pointerState.scaleY;
    if (pointerState.mode === 'move') {
      piece.x = snapClamp(pointerState.original.x + dx, 0, wall.wall_width - piece.w);
      piece.y = snapClamp(pointerState.original.y + dy, 0, wall.wall_height - piece.h);
    } else {
      piece.w = snapClamp(pointerState.original.w + dx, 4, wall.wall_width - piece.x);
      piece.h = snapClamp(pointerState.original.h + dy, 4, wall.wall_height - piece.y);
    }
    const el = pointerState.pieceEl;
    if (el?.isConnected) {
      el.style.left = `${(piece.x / wall.wall_width) * 100}%`;
      el.style.top = `${(piece.y / wall.wall_height) * 100}%`;
      el.style.width = `${(piece.w / wall.wall_width) * 100}%`;
      el.style.height = `${(piece.h / wall.wall_height) * 100}%`;
      const label = el.querySelector('.piece-label');
      if (label) label.textContent = `${formatInches(piece.w)} × ${formatInches(piece.h)}`;
    }
  });

  stage.addEventListener('pointerup', event => {
    if (!pointerState || event.pointerId !== pointerState.pointerId) return;
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
    pointerState = null;
    renderStage();
    renderInspector();
    commit();
  });

  rerender();
  return { rerender };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function snapClamp(value, min, max, step = 0.25) {
  return clamp(Math.round(value / step) * step, min, max);
}

function formatInches(value) {
  return Number(value || 0).toFixed(2).replace(/\.?0+$/, '');
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));
}

function escapeAttr(value = '') {
  return escapeHtml(value).replace(/`/g, '&#96;');
}
