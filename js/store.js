// store.js — ชั้นข้อมูล: CRUD ต่อ entity, soft delete (ถังขยะ), สถิติรายวัน, settings
import { dbGet, dbGetAll, dbGetBy, dbPut, dbDelete, dbBulkDelete, dbBulkPut } from './db.js';
import { countWords } from './wordcount.js';

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));
export const now = () => Date.now();
export const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const alive = (rows) => rows.filter((r) => !r.deletedAt);
const sortOrder = (rows) => rows.sort((a, b) => (a.order || 0) - (b.order || 0));

// ---------- settings ----------
let _settings = null;
export async function getSettings() {
  if (_settings) return _settings;
  _settings = (await dbGet('settings', 'app')) || { key: 'app', theme: 'system', fontSize: 18 };
  return _settings;
}
export async function saveSettings(patch) {
  const s = await getSettings();
  Object.assign(s, patch);
  await dbPut('settings', s);
  return s;
}

// ---------- stories ----------
export async function listStories() {
  return sortOrder(alive(await dbGetAll('stories')));
}
export async function getStory(id) {
  return dbGet('stories', id);
}
export async function createStory(title) {
  const all = await dbGetAll('stories');
  const story = {
    id: uid(), title: title || 'เรื่องใหม่', order: all.length,
    goalWordsPerDay: 0, createdAt: now(), updatedAt: now(),
  };
  await dbPut('stories', story);
  return story;
}
export async function saveStory(story) {
  story.updatedAt = now();
  return dbPut('stories', story);
}

// ---------- generic CRUD สำหรับ entity ที่ผูกกับเรื่อง ----------
async function listByStory(storeName, storyId) {
  return sortOrder(alive(await dbGetBy(storeName, 'byStory', storyId)));
}

export const listIdeas = (sid) => listByStory('ideas', sid);
export const listChapters = (sid) => listByStory('chapters', sid);
export const listCharacters = (sid) => listByStory('characters', sid);
export const listPlaces = (sid) => listByStory('places', sid);
export const listEvents = (sid) => listByStory('events', sid);
export const listWorldNotes = (sid) => listByStory('worldNotes', sid);
export const listRelations = async (sid) => alive(await dbGetBy('relations', 'byStory', sid));
export const listEventLinks = async (sid) => alive(await dbGetBy('eventLinks', 'byStory', sid));

export async function listPhases(characterId) {
  return sortOrder(alive(await dbGetBy('charPhases', 'byChar', characterId)));
}

export const put = dbPut;
export const get = dbGet;

export async function createIdea(storyId, data = {}) {
  const rows = await listIdeas(storyId);
  const idea = { id: uid(), storyId, title: '', content: '', status: 'candidate', color: '#8b7cf6', order: rows.length, updatedAt: now(), ...data };
  await dbPut('ideas', idea);
  return idea;
}

export async function createChapter(storyId, data = {}) {
  const rows = await listChapters(storyId);
  const ch = { id: uid(), storyId, title: `ตอนที่ ${rows.length + 1}`, content: '', order: rows.length, status: 'draft', wordCount: 0, arcId: null, outline: '', updatedAt: now(), ...data };
  await dbPut('chapters', ch);
  return ch;
}

export async function saveChapter(ch) {
  ch.wordCount = countWords(ch.content);
  ch.updatedAt = now();
  await dbPut('chapters', ch);
  await recordDailyStat(ch.storyId);
  return ch;
}

export async function createCharacter(storyId, data = {}) {
  const rows = await listCharacters(storyId);
  const c = { id: uid(), storyId, name: '', color: '#e8618c', order: rows.length, updatedAt: now(), ...data };
  await dbPut('characters', c);
  return c;
}

export async function createPhase(characterId, storyId, data = {}) {
  const rows = await listPhases(characterId);
  const p = { id: uid(), characterId, storyId, label: '', description: '', imageId: null, order: rows.length, ...data };
  await dbPut('charPhases', p);
  return p;
}

export async function createPlace(storyId, data = {}) {
  const rows = await listPlaces(storyId);
  const p = { id: uid(), storyId, name: '', description: '', imageId: null, order: rows.length, ...data };
  await dbPut('places', p);
  return p;
}

export async function createEvent(storyId, data = {}) {
  const rows = await listEvents(storyId);
  const ev = {
    id: uid(), storyId, title: '', description: '', timeLabel: '',
    placeId: null, chapterId: null, trackId: null, arcId: null, color: null,
    characterIds: [], order: rows.length, ...data,
  };
  await dbPut('events', ev);
  return ev;
}

export async function createRelation(storyId, fromId, toId, label, color) {
  const r = { id: uid(), storyId, fromId, toId, label: label || '', color: color || '#999' };
  await dbPut('relations', r);
  return r;
}

export async function createWorldNote(storyId, data = {}) {
  const rows = await listWorldNotes(storyId);
  const n = { id: uid(), storyId, title: '', content: '', category: 'rule', order: rows.length, updatedAt: now(), ...data };
  await dbPut('worldNotes', n);
  return n;
}

export async function createEventLink(storyId, data = {}) {
  const l = { id: uid(), storyId, fromId: null, toId: null, label: '', color: '#9aa0a6', dashed: false, ...data };
  await dbPut('eventLinks', l);
  return l;
}

// ---------- รูปภาพ (เก็บ Blob, ย่อก่อนเก็บ) ----------
export async function saveImage(storyId, file) {
  const blob = await resizeImage(file, 1280, 0.8);
  const img = { id: uid(), storyId, blob, type: blob.type, createdAt: now() };
  await dbPut('images', img);
  return img;
}

const _urlCache = new Map();
export async function imageUrl(imageId) {
  if (!imageId) return null;
  if (_urlCache.has(imageId)) return _urlCache.get(imageId);
  const img = await dbGet('images', imageId);
  if (!img || !img.blob) return null;
  const url = URL.createObjectURL(img.blob);
  _urlCache.set(imageId, url);
  return url;
}

export async function deleteImage(imageId) {
  if (!imageId) return;
  if (_urlCache.has(imageId)) {
    URL.revokeObjectURL(_urlCache.get(imageId));
    _urlCache.delete(imageId);
  }
  await dbDelete('images', imageId);
}

// ถอดรหัสรูปด้วย <img> ก่อน (Safari หมุนตาม EXIF ให้ และรองรับ HEIC จากกล้อง iPhone)
// ถ้าไม่ได้ค่อย fallback เป็น createImageBitmap
function decodeViaImg(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ src: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')); };
    img.src = url;
  });
}

async function resizeImage(file, maxDim, quality) {
  let d = null;
  try {
    d = await decodeViaImg(file);
  } catch {
    try {
      const bmp = await createImageBitmap(file);
      d = { src: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
    } catch {
      return file; // ถ้าย่อไม่ได้ (ฟอร์แมตแปลก) เก็บต้นฉบับ
    }
  }
  try {
    if (!d.w || !d.h) return file;
    const scale = Math.min(1, maxDim / Math.max(d.w, d.h));
    const w = Math.max(1, Math.round(d.w * scale)), h = Math.max(1, Math.round(d.h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(d.src, 0, 0, w, h);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
    return blob || file;
  } catch {
    return file;
  } finally {
    try { d.done(); } catch {}
  }
}

// ---------- เวอร์ชันของตอน ----------
const MAX_VERSIONS = 20;
export async function listVersions(chapterId) {
  const rows = await dbGetBy('chapterVersions', 'byChapter', chapterId);
  return rows.sort((a, b) => b.savedAt - a.savedAt);
}
export async function saveVersion(chapter, label) {
  const v = {
    id: uid(), chapterId: chapter.id, storyId: chapter.storyId,
    content: chapter.content, wordCount: countWords(chapter.content),
    savedAt: now(), label: label || '',
  };
  await dbPut('chapterVersions', v);
  const all = await listVersions(chapter.id);
  if (all.length > MAX_VERSIONS) {
    await dbBulkDelete('chapterVersions', all.slice(MAX_VERSIONS).map((x) => x.id));
  }
  return v;
}
// snapshot อัตโนมัติ: ครั้งแรกที่เริ่มแก้ตอนในแต่ละวัน เก็บเนื้อหาก่อนแก้ไว้
const _snapshotDone = new Set();
export async function autoSnapshot(chapter, contentBeforeEdit) {
  const k = chapter.id + '|' + todayKey();
  if (_snapshotDone.has(k)) return;
  _snapshotDone.add(k);
  if (!contentBeforeEdit || !contentBeforeEdit.trim()) return;
  const versions = await listVersions(chapter.id);
  const today = todayKey();
  const hasToday = versions.some((v) => {
    const d = new Date(v.savedAt);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` === today;
  });
  if (!hasToday) {
    await saveVersion({ ...chapter, content: contentBeforeEdit }, 'อัตโนมัติ');
  }
}

// ---------- สถิติรายวัน ----------
export async function recordDailyStat(storyId) {
  const chapters = await listChapters(storyId);
  const total = chapters.reduce((s, c) => s + (c.wordCount || 0), 0);
  const date = todayKey();
  await dbPut('dailyStats', { key: `${storyId}|${date}`, storyId, date, totalWords: total });
}

export async function getDailyStats(storyId) {
  const rows = await dbGetBy('dailyStats', 'byStory', storyId);
  return rows.sort((a, b) => (a.date < b.date ? -1 : 1));
}

// คำที่เขียนได้ในแต่ละวัน = ยอดรวมวันนั้น - ยอดรวมของวันที่มีบันทึกก่อนหน้า
export function dailyDeltas(stats) {
  const out = [];
  let prev = 0;
  for (const s of stats) {
    out.push({ date: s.date, words: Math.max(0, s.totalWords - prev), total: s.totalWords });
    prev = s.totalWords;
  }
  return out;
}

// ---------- ถังขยะ (soft delete) ----------
const TRASHABLE = ['stories', 'chapters', 'ideas', 'characters', 'places', 'events', 'worldNotes'];

export async function trashItem(storeName, item) {
  item.deletedAt = now();
  await dbPut(storeName, item);
}
export async function restoreItem(storeName, item) {
  delete item.deletedAt;
  await dbPut(storeName, item);
}

export async function listTrash() {
  const out = [];
  for (const st of TRASHABLE) {
    const rows = await dbGetAll(st);
    for (const r of rows) {
      if (r.deletedAt) out.push({ store: st, item: r });
    }
  }
  return out.sort((a, b) => b.item.deletedAt - a.item.deletedAt);
}

// ลบจริง + ลบข้อมูลลูกของมัน
export async function hardDelete(storeName, item) {
  if (storeName === 'stories') {
    const sid = item.id;
    const kill = async (st) => {
      const rows = await dbGetBy(st, 'byStory', sid);
      await dbBulkDelete(st, rows.map((r) => r.id === undefined ? r.key : r.id));
    };
    for (const st of ['ideas', 'chapters', 'chapterVersions', 'characters', 'charPhases', 'places', 'events', 'relations', 'worldNotes', 'eventLinks']) await kill(st);
    const stats = await dbGetBy('dailyStats', 'byStory', sid);
    await dbBulkDelete('dailyStats', stats.map((r) => r.key));
    const imgs = await dbGetBy('images', 'byStory', sid);
    for (const im of imgs) await deleteImage(im.id);
    await dbDelete('graphLayout', sid);
    await dbDelete('eventLayout', sid);
  } else if (storeName === 'chapters') {
    const vers = await dbGetBy('chapterVersions', 'byChapter', item.id);
    await dbBulkDelete('chapterVersions', vers.map((v) => v.id));
  } else if (storeName === 'characters') {
    const phases = await dbGetBy('charPhases', 'byChar', item.id);
    for (const p of phases) { if (p.imageId) await deleteImage(p.imageId); }
    await dbBulkDelete('charPhases', phases.map((p) => p.id));
    if (item.imageId) await deleteImage(item.imageId);
    for (const gid of item.galleryIds || []) await deleteImage(gid);
    // ลบเส้นความสัมพันธ์ที่เกี่ยวข้อง
    const rels = await dbGetBy('relations', 'byStory', item.storyId);
    await dbBulkDelete('relations', rels.filter((r) => r.fromId === item.id || r.toId === item.id).map((r) => r.id));
  } else if (storeName === 'events') {
    const links = await dbGetBy('eventLinks', 'byStory', item.storyId);
    await dbBulkDelete('eventLinks', links.filter((l) => l.fromId === item.id || l.toId === item.id).map((l) => l.id));
  } else if (storeName === 'places' && item.imageId) {
    await deleteImage(item.imageId);
  }
  await dbDelete(storeName, item.id);
}

// ล้างถังขยะอัตโนมัติ: เกิน 30 วันลบจริง
export async function purgeOldTrash() {
  const cutoff = now() - 30 * 24 * 3600 * 1000;
  const trash = await listTrash();
  for (const t of trash) {
    if (t.item.deletedAt < cutoff) await hardDelete(t.store, t.item);
  }
}

export { dbBulkPut };
