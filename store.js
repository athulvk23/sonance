// Settings live in localStorage. Imported music lives in IndexedDB. Both stay in this browser.

export const saved = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(`sonance_${key}`)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`sonance_${key}`, JSON.stringify(value));
    } catch {
      // Private windows may refuse to save; the app still works until it is closed
    }
  },
};

let opening;
function database() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('sonance', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('tracks', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function run(mode, action) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tracks', mode);
    const request = action(tx.objectStore('tracks'));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const allTracks = () => run('readonly', s => s.getAll());
export const saveTrack = track => run('readwrite', s => s.put(track));
export const deleteTrack = id => run('readwrite', s => s.delete(id));
