/* ==========================================================================
   C-3 浏览器本地 IndexedDB 公开条款缓存引擎
   - 仅存储公开官方高校条款与版本标记，绝不存储任何个人信息
   - 二次打开 < 50ms 瞬时恢复全库，同时异步比对服务端版本标记；版本变更才重新下载
   ========================================================================== */

const DB_NAME = 'wc-handbook-cache-v9';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const CACHE_KEY = 'active-handbook-rows';

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('openDB failed'));
  });
}

export async function readHandbookCache() {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(CACHE_KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (val && val.versionTag && Array.isArray(val.rows) && val.rows.length > 0) {
          resolve(val);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function writeHandbookCache(versionTag, rows) {
  if (!versionTag || !Array.isArray(rows) || !rows.length) return false;
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        versionTag: String(versionTag),
        savedAt: Date.now(),
        rows
      }, CACHE_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function clearHandbookCache() {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(CACHE_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}
