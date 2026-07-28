const CONFIG = window.ROOM_REVAMP_CONFIG || {};
const SUPABASE_KEY = CONFIG.supabasePublishableKey || CONFIG.supabaseAnonKey || '';
const LOCAL_KEY = 'roommuse:data:v1';
const DB_NAME = 'roommuse-files';
const DB_VERSION = 1;
const STARTER_PRODUCTS = [
  {
    asin: 'B0DPSBZ67M',
    title: 'Amazon item B0DPSBZ67M',
    category: 'Other',
    url: 'https://www.amazon.com/dp/B0DPSBZ67M'
  },
  {
    asin: 'B08ZM1VBT9',
    title: 'Easeking LED sunset lamp',
    category: 'Lighting',
    url: 'https://www.amazon.com/dp/B08ZM1VBT9'
  },
  {
    asin: 'B0FKYZX58Q',
    title: 'Amazon item B0FKYZX58Q',
    category: 'Other',
    url: 'https://www.amazon.com/dp/B0FKYZX58Q'
  },
  {
    asin: 'B08H1ZWYS1',
    title: 'Amazon item B08H1ZWYS1',
    category: 'Other',
    url: 'https://www.amazon.com/dp/B08H1ZWYS1'
  },
  {
    productId: '606488990975125',
    title: 'Funny goose wall art poster',
    category: 'Art',
    vendor: 'Temu',
    url: 'https://www.temu.com/goods.html?goods_id=606488990975125'
  },
  {
    productId: '601101416023700',
    title: 'Temu item 601101416023700',
    category: 'Other',
    vendor: 'Temu',
    url: 'https://www.temu.com/goods.html?goods_id=601101416023700'
  }
];

const seed = {
  settings: [{
    id: 'settings', budget: 1800, wall_width: 144, wall_height: 96,
    wall_color: '#e7d8c7', currency: 'USD', updated_at: new Date().toISOString()
  }],
  items: [
    {
      id: crypto.randomUUID(), title: 'Rice-paper floor lamp', category: 'Lighting',
      vendor: 'Shortlist', url: '', image_url: '', status: 'Shortlist', priority: 'High',
      quantity: 1, unit_price: 120, tax: 0, shipping: 0, eta_date: '', room_zone: 'Reading corner',
      dimensions: 'Approx. 60–65 in tall', notes: 'Warm 2200–2700K bulb; dimmable preferred.',
      created_at: new Date().toISOString()
    },
    {
      id: crypto.randomUUID(), title: 'Rust + olive pillow covers', category: 'Textiles',
      vendor: 'Idea', url: '', image_url: '', status: 'Idea', priority: 'Medium',
      quantity: 3, unit_price: 28, tax: 0, shipping: 0, eta_date: '', room_zone: 'Sofa',
      dimensions: '20 × 20 in', notes: 'Mix velvet, woven texture, and one playful pattern.',
      created_at: new Date().toISOString()
    },
    {
      id: crypto.randomUUID(), title: 'First gallery-wall print batch', category: 'Printing',
      vendor: 'Perfect Copy & Print', url: 'https://www.printstores.com/page/products-posters-banners',
      image_url: '', status: 'Idea', priority: 'High', quantity: 6, unit_price: 18,
      tax: 0, shipping: 0, eta_date: '', room_zone: 'Main wall', dimensions: 'Mixed sizes',
      notes: 'Print one test image first before committing to the full batch.', created_at: new Date().toISOString()
    },
    ...STARTER_PRODUCTS.map(starterProductRecord)
  ],
  inspiration: [],
  art_assets: [],
  wall_layouts: [{
    id: 'default-wall', name: 'Main sofa wall', wall_width: 144, wall_height: 96,
    wall_color: '#e7d8c7', layout: [], created_at: new Date().toISOString(), updated_at: new Date().toISOString()
  }],
  tasks: [
    { id: crypto.randomUUID(), title: 'Measure the main wall and sofa width', done: false, due_date: '', phase: 'Measure', created_at: new Date().toISOString() },
    { id: crypto.randomUUID(), title: 'Choose the room’s 5-color palette', done: false, due_date: '', phase: 'Direction', created_at: new Date().toISOString() },
    { id: crypto.randomUUID(), title: 'Test-print one art file at final size', done: false, due_date: '', phase: 'Print', created_at: new Date().toISOString() }
  ]
};

function loadLocal() {
  const parsed = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
  if (parsed) return migrateLocal(parsed);
  localStorage.setItem(LOCAL_KEY, JSON.stringify(seed));
  return structuredClone(seed);
}

function saveLocal(data) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
}

function starterProductRecord(product) {
  return {
    id: crypto.randomUUID(),
    title: product.title,
    category: product.category,
    vendor: product.vendor || 'Amazon',
    url: product.url,
    image_url: '',
    status: 'Ordered',
    priority: 'Medium',
    quantity: 1,
    unit_price: 0,
    tax: 0,
    shipping: 0,
    eta_date: '',
    room_zone: '',
    dimensions: '',
    notes: 'Imported from a product link. Run AI analysis to fill in the product details.',
    created_at: new Date().toISOString()
  };
}

function migrateLocal(data) {
  data.items ||= [];
  let changed = false;
  for (const product of STARTER_PRODUCTS) {
    const identifier = product.asin || product.productId;
    const existing = data.items.find(item => String(item.url || '').includes(identifier));
    if (!existing) {
      data.items.push(starterProductRecord(product));
      changed = true;
      continue;
    }
    if (!existing.status || ['Idea', 'Shortlist'].includes(existing.status)) {
      existing.status = 'Ordered';
      changed = true;
    }
    if (/^(Amazon|Temu) item [A-Z0-9]+$/.test(existing.title) && product.title !== existing.title) {
      existing.title = product.title;
      existing.category = product.category;
      changed = true;
    }
  }
  if (changed) saveLocal(data);
  return data;
}

function openFileDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function putBlob(id, blob) {
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    tx.objectStore('files').put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getBlob(id) {
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readonly');
    const req = tx.objectStore('files').get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

class RoomStore {
  constructor() {
    this.mode = CONFIG.supabaseUrl && SUPABASE_KEY ? 'supabase' : 'local';
    this.local = loadLocal();
    this.supabase = null;
    this.user = null;
  }

  async init() {
    if (this.mode === 'supabase') {
      const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
      this.supabase = createClient(CONFIG.supabaseUrl, SUPABASE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      const { data } = await this.supabase.auth.getSession();
      this.user = data.session?.user || null;
      this.supabase.auth.onAuthStateChange((_event, session) => {
        this.user = session?.user || null;
        window.dispatchEvent(new CustomEvent('roommuse:auth-change'));
      });
    }
    return this;
  }

  async signIn(email) {
    if (this.mode !== 'supabase') throw new Error('Supabase is not configured.');
    const redirect = location.href.split('#')[0];
    const { error } = await this.supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirect }
    });
    if (error) throw error;
  }

  async signOut() {
    if (this.supabase) await this.supabase.auth.signOut();
  }

  async analyzeProducts(urls, existingItems = []) {
    if (this.mode !== 'supabase') throw new Error('Connect Supabase to run AI analysis.');
    this.requireUser();
    const context = existingItems.map(item => ({
      title: item.title,
      category: item.category,
      status: item.status,
      room_zone: item.room_zone,
      notes: item.notes
    }));
    const { data, error } = await this.supabase.functions.invoke('analyze-products', {
      body: { urls, existingItems: context }
    });
    if (error) throw error;
    if (!data?.products || !data?.analysis) throw new Error('The AI analysis returned an incomplete result.');
    return data;
  }

  requireUser() {
    if (this.mode === 'supabase' && !this.user) throw new Error('Sign in first to sync your room.');
  }

  async list(table) {
    if (this.mode === 'local') return structuredClone(this.local[table] || []);
    this.requireUser();
    const { data, error } = await this.supabase.from(table).select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  async upsert(table, record) {
    const next = { ...record };
    next.id ||= crypto.randomUUID();
    next.updated_at = new Date().toISOString();
    if (!next.created_at) next.created_at = next.updated_at;

    if (this.mode === 'local') {
      const rows = this.local[table] || (this.local[table] = []);
      const index = rows.findIndex(row => row.id === next.id);
      if (index >= 0) rows[index] = { ...rows[index], ...next };
      else rows.unshift(next);
      saveLocal(this.local);
      return structuredClone(next);
    }

    this.requireUser();
    next.user_id = this.user.id;
    const { data, error } = await this.supabase.from(table).upsert(next).select().single();
    if (error) throw error;
    return data;
  }

  async remove(table, id) {
    if (this.mode === 'local') {
      this.local[table] = (this.local[table] || []).filter(row => row.id !== id);
      saveLocal(this.local);
      return;
    }
    this.requireUser();
    const { error } = await this.supabase.from(table).delete().eq('id', id);
    if (error) throw error;
  }

  async saveFile(file, folder = 'uploads') {
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-');
    if (this.mode === 'local') {
      const id = `${crypto.randomUUID()}-${cleanName}`;
      await putBlob(id, file);
      return { file_path: `idb:${id}`, file_type: file.type, original_name: file.name };
    }

    this.requireUser();
    const path = `${this.user.id}/${folder}/${crypto.randomUUID()}-${cleanName}`;
    const { error } = await this.supabase.storage.from('room-files').upload(path, file, {
      cacheControl: '3600', upsert: false, contentType: file.type
    });
    if (error) throw error;
    return { file_path: path, file_type: file.type, original_name: file.name };
  }

  async resolveFile(filePath) {
    if (!filePath) return '';
    if (filePath.startsWith('idb:')) {
      const blob = await getBlob(filePath.slice(4));
      return blob ? URL.createObjectURL(blob) : '';
    }
    if (this.mode === 'supabase') {
      const { data, error } = await this.supabase.storage.from('room-files').createSignedUrl(filePath, 3600);
      if (error) return '';
      return data.signedUrl;
    }
    return filePath;
  }

  async exportData() {
    if (this.mode === 'local') return structuredClone(this.local);
    this.requireUser();
    const result = {};
    for (const table of ['settings', 'items', 'inspiration', 'art_assets', 'wall_layouts', 'tasks']) {
      result[table] = await this.list(table);
    }
    return result;
  }

  async importLocal(data) {
    if (this.mode !== 'local') throw new Error('JSON import is available in local mode only.');
    const needed = ['settings', 'items', 'inspiration', 'art_assets', 'wall_layouts', 'tasks'];
    for (const key of needed) if (!Array.isArray(data[key])) throw new Error(`Missing ${key} array.`);
    this.local = data;
    saveLocal(this.local);
  }

  resetLocal() {
    this.local = structuredClone(seed);
    saveLocal(this.local);
  }
}

export const store = await new RoomStore().init();
