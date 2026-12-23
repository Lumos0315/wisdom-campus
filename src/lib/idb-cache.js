const DB_NAME = 'wc-handbook-cache-v9';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const CACHE_KEY = 'active-handbook-rows';
function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) { db.createObjectStore(STORE_NAME); }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('openDB failed'));
    req.onblocked = () => reject(new Error('openDB blocked'));
  });
}
function safeCloseDB(db) {
  try { db?.close(); } catch {}
}
export async function readHandbookCache() {
  let db = null;
  try {
    db = await openDB();
    return await new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        safeCloseDB(db);
        resolve(val);
      };
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(CACHE_KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (val && val.versionTag && Array.isArray(val.rows) && val.rows.length > 0) {
          done(val);
        } else { done(null); }
      };
      req.onerror = () => done(null);
      tx.onabort = () => done(null);
      tx.onerror = () => done(null);
    });
  } catch {
    safeCloseDB(db);
    return null;
  }
}
export async function writeHandbookCache(versionTag, rows) {
  if (!versionTag || !Array.isArray(rows) || !rows.length) return false;
  let db = null;
  try {
    db = await openDB();
    return await new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        safeCloseDB(db);
        resolve(ok);
      };
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        versionTag: String(versionTag),
        savedAt: Date.now(),
        rows
      }, CACHE_KEY);
      tx.oncomplete = () => done(true);
      tx.onerror = () => done(false);
      tx.onabort = () => done(false);
    });
  } catch {
    safeCloseDB(db);
    return false;
  }
}
export async function clearHandbookCache() {
  let db = null;
  try {
    db = await openDB();
    return await new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        safeCloseDB(db);
        resolve(ok);
      };
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(CACHE_KEY);
      tx.oncomplete = () => done(true);
      tx.onerror = () => done(false);
      tx.onabort = () => done(false);
    });
  } catch {
    safeCloseDB(db);
    return false;
  }
}
