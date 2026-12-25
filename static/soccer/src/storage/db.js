// IndexedDB storage for unlimited replays (oldest -> newest) & career persistence

const DB_NAME = 'MiniSoccerCareerDB';
const DB_VERSION = 1;
const REPLAY_STORE = 'replays';
const CAREER_STORE = 'career';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(REPLAY_STORE)) {
        const store = db.createObjectStore(REPLAY_STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(CAREER_STORE)) {
        db.createObjectStore(CAREER_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function saveReplay(replay) {
  const db = await openDB();
  const record = {
    id: replay.id || `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: replay.createdAt || Date.now(),
    name: replay.name || 'Saved Goal',
    meta: replay.meta || {},
    frames: replay.frames || [],
    netImpulse: replay.netImpulse || null,
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REPLAY_STORE, 'readwrite');
    tx.objectStore(REPLAY_STORE).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllReplaysOldestFirst() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REPLAY_STORE, 'readonly');
    const store = tx.objectStore(REPLAY_STORE);
    const index = store.index('createdAt');
    const req = index.getAll();
    req.onsuccess = () => {
      const rows = (req.result || []).sort((a, b) => a.createdAt - b.createdAt);
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function renameReplay(id, newName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REPLAY_STORE, 'readwrite');
    const store = tx.objectStore(REPLAY_STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const rec = getReq.result;
      if (!rec) return resolve(null);
      rec.name = newName.trim() || rec.name;
      store.put(rec);
      tx.oncomplete = () => resolve(rec);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function deleteReplay(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REPLAY_STORE, 'readwrite');
    tx.objectStore(REPLAY_STORE).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveCareerState(state) {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(CAREER_STORE, 'readwrite');
      tx.objectStore(CAREER_STORE).put({ key: 'active', data: state, updatedAt: Date.now() });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('Failed to persist career state:', err);
    return false;
  }
}

export async function loadCareerState() {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(CAREER_STORE, 'readonly');
      const req = tx.objectStore(CAREER_STORE).get('active');
      req.onsuccess = () => resolve(req.result ? req.result.data : null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to load career state:', err);
    return null;
  }
}

export async function clearCareerState() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(CAREER_STORE, 'readwrite');
    tx.objectStore(CAREER_STORE).delete('active');
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}
