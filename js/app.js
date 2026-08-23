// app.js — โครงแอป: router, header, tab bar, theme, PWA
import { openDB } from './db.js';
import { getSettings, saveSettings, getStory, purgeOldTrash } from './store.js';
import { esc, toast } from './ui/components.js';
import * as home from './ui/home.js';
import * as write from './ui/write.js';
import * as plot from './ui/ideas.js';
import * as world from './ui/characters.js';
import * as more from './ui/more.js';

const TABS = [
  { id: 'write', label: 'เขียน', icon: '✍️', view: write },
  { id: 'plot', label: 'พล็อต', icon: '🗂️', view: plot },
  { id: 'world', label: 'โลก', icon: '🌍', view: world },
  { id: 'more', label: 'อื่น ๆ', icon: '☰', view: more },
];

const headerEl = document.querySelector('#app-header .header-inner');
const mainEl = document.getElementById('app-main');
const tabbarEl = document.getElementById('tabbar');

export const ctx = {
  storyId: null,
  story: null,
  settings: null,
  navigate,
  refreshHeader: renderHeader,
};

let currentRoute = { name: 'home' };

export function navigate(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('/').filter(Boolean);
  if (parts[0] === 's' && parts[1]) {
    const tab = TABS.some((t) => t.id === parts[2]) ? parts[2] : 'write';
    return { name: 'story', storyId: parts[1], tab };
  }
  return { name: 'home' };
}

async function route() {
  const r = parseHash();
  currentRoute = r;
  document.body.classList.remove('typing');

  if (r.name === 'home') {
    ctx.storyId = null;
    ctx.story = null;
    document.body.classList.add('no-tabbar');
    tabbarEl.hidden = true;
    renderHeader();
    mainEl.innerHTML = '';
    await home.render(mainEl, ctx);
    return;
  }

  // ในเรื่อง
  const story = await getStory(r.storyId);
  if (!story || story.deletedAt) {
    location.hash = '#/';
    return;
  }
  ctx.storyId = r.storyId;
  ctx.story = story;
  await saveSettings({ lastStoryId: r.storyId, lastTab: r.tab });
  document.body.classList.remove('no-tabbar');
  tabbarEl.hidden = false;
  renderHeader();
  renderTabbar(r.tab);
  mainEl.innerHTML = '';
  const tab = TABS.find((t) => t.id === r.tab);
  await tab.view.render(mainEl, ctx);
  window.scrollTo(0, 0);
}

function renderHeader() {
  if (currentRoute.name === 'home') {
    headerEl.innerHTML = `<div class="header-title" style="padding-left:6px">📖 เขียนนิยาย</div>`;
    return;
  }
  const tab = TABS.find((t) => t.id === currentRoute.tab);
  headerEl.innerHTML = `
    <button class="icon-btn" id="btn-back" aria-label="กลับ">‹</button>
    <div class="header-title">${esc(ctx.story?.title || '')}
      <div class="header-sub">${tab ? tab.label : ''}</div>
    </div>`;
  headerEl.querySelector('#btn-back').onclick = () => navigate('#/');
}

function renderTabbar(active) {
  tabbarEl.innerHTML = TABS.map((t) => `
    <button class="tab-btn ${t.id === active ? 'active' : ''}" data-tab="${t.id}">
      <span class="tab-icon">${t.icon}</span><span>${t.label}</span>
    </button>`).join('');
  tabbarEl.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => navigate(`#/s/${ctx.storyId}/${btn.dataset.tab}`);
  });
}

function applyTheme(settings) {
  const t = settings.theme || 'system';
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  document.documentElement.style.setProperty('--write-font-size', (settings.fontSize || 18) + 'px');
}
export { applyTheme };

async function init() {
  await openDB();
  ctx.settings = await getSettings();
  applyTheme(ctx.settings);
  purgeOldTrash().catch(() => {});

  // ขอ persistent storage กัน iOS ล้างข้อมูล
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }

  // service worker — ข้ามตอนรันในเครื่อง (dev) ไม่งั้น cache จะบังโค้ดที่เพิ่งแก้
  const isDev = ['localhost', '127.0.0.1'].includes(location.hostname);
  if ('serviceWorker' in navigator) {
    if (isDev) {
      navigator.serviceWorker.getRegistrations()
        .then((rs) => rs.forEach((r) => r.unregister()))
        .then(() => caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))))
        .catch(() => {});
    } else {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  window.addEventListener('hashchange', route);

  // เปิดแอปแล้วพากลับไปหน้าเดิมที่ใช้อยู่
  if (!location.hash && ctx.settings.lastStoryId) {
    const s = await getStory(ctx.settings.lastStoryId);
    if (s && !s.deletedAt) {
      location.hash = `#/s/${s.id}/${ctx.settings.lastTab || 'write'}`;
      return; // hashchange จะเรียก route ให้
    }
  }
  await route();
}

init().catch((err) => {
  console.error(err);
  toast('เกิดข้อผิดพลาดตอนเปิดแอป');
});
