// db.js — IndexedDB wrapper (Promise-based, ไม่ใช้ library)
const DB_NAME = 'webwriter';
const DB_VERSION = 2;

// stores ที่มี index byStory (storyId)
const STORY_STORES = ['ideas', 'chapters', 'chapterVersions', 'characters', 'charPhases', 'places', 'images', 'events', 'relations', 'dailyStats', 'worldNotes', 'eventLinks'];

let _db = null;

export function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      const mk = (name, keyPath, indexes = []) => {
        if (db.objectStoreNames.contains(name)) return;
        const st = db.createObjectStore(name, { keyPath });
        for (const idx of indexes) st.createIndex(idx.name, idx.key, idx.opts || {});
      };
      mk('stories', 'id');
      mk('ideas', 'id', [{ name: 'byStory', key: 'storyId' }]);
      mk('chapters', 'id', [{ name: 'byStory', key: 'storyId' }]);
      mk('chapterVersions', 'id', [
        { name: 'byStory', key: 'storyId' },
        { name: 'byChapter', key: 'chapterId' },
      ]);
      mk('characters', 'id', [{ name: 'byStory', key: 'storyId' }]);
      mk('charPhases', 'id', [
        { name: 'byStory', key: 'storyId' },
        { name: 'byChar', key: 'characterId' },
      ]);
      mk('places', 'id', [{ name: 'byStory', key: 'storyId' }]);
      mk('images', 'id', [{ name: 'byStory', key: 'storyId' }]);
      mk('events', 'id', [{ name: 'byStory', key: 'storyId' }]);
      mk('relations', 'id', [{ name: 'byStory', key: 'storyId' }]);
      mk('graphLayout', 'storyId');
      mk('dailyStats', 'key', [{ name: 'byStory', key: 'storyId' }]);
      mk('settings', 'key');
      // v2: ข้อมูลโลก + ผังใยเหตุการณ์
      mk('worldNotes', 'id', [{ name: 'byStory', key: 'storyId' }]);
      mk('eventLinks', 'id', [{ name: 'byStory', key: 'storyId' }]);
      mk('eventLayout', 'storyId');
    };
    req.onsuccess = () => { _db = req.result; resolve(_db); };
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('tx aborted'));
  });
}

function reqProm(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function dbGet(store, key) {
  const db = await openDB();
  return reqProm(db.transaction(store).objectStore(store).get(key));
}

export async function dbGetAll(store) {
  const db = await openDB();
  return reqProm(db.transaction(store).objectStore(store).getAll());
}

export async function dbGetBy(store, indexName, value) {
  const db = await openDB();
  return reqProm(db.transaction(store).objectStore(store).index(indexName).getAll(value));
}

export async function dbPut(store, value) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  await txDone(tx);
  return value;
}

export async function dbBulkPut(store, values) {
  if (!values.length) return;
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  for (const v of values) tx.objectStore(store).put(v);
  await txDone(tx);
}

export async function dbDelete(store, key) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await txDone(tx);
}

export async function dbBulkDelete(store, keys) {
  if (!keys.length) return;
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  for (const k of keys) tx.objectStore(store).delete(k);
  await txDone(tx);
}

export async function dbClear(store) {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).clear();
  await txDone(tx);
}

export const ALL_STORES = ['stories', ...STORY_STORES, 'graphLayout', 'eventLayout', 'settings'];
