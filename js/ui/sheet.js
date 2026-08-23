// sheet.js — bottom sheet ดูโน้ตคู่จอเขียน (อ่านอย่างเดียว)
import { listIdeas, listCharacters, listPhases, listEvents, listPlaces, listChapters, listWorldNotes, imageUrl } from '../store.js';
import { esc } from './components.js';
import { fmtNum } from '../wordcount.js';
import { WN_CATS } from './worldnotes.js';

const TABS = [
  { id: 'ideas', label: '💡 ไอเดีย' },
  { id: 'chars', label: '👥 ตัวละคร' },
  { id: 'world', label: '🌍 โลก' },
  { id: 'timeline', label: '⏱ ไทม์ไลน์' },
  { id: 'chapters', label: '📖 ตอน' },
];

let sheetEl = null;

export function openSheet(ctx) {
  closeSheet();
  sheetEl = document.createElement('div');
  sheetEl.id = 'note-sheet';
  sheetEl.innerHTML = `
    <div class="sheet-handle-row">
      <div class="sheet-handle"></div>
      <button class="icon-btn sheet-close" aria-label="ปิด">✕</button>
    </div>
    <div class="sheet-tabs">${TABS.map((t) => `<button data-tab="${t.id}">${t.label}</button>`).join('')}</div>
    <div class="sheet-content"></div>`;
  document.body.appendChild(sheetEl);
  requestAnimationFrame(() => sheetEl.classList.add('open'));

  sheetEl.querySelector('.sheet-close').onclick = closeSheet;
  sheetEl.querySelectorAll('.sheet-tabs button').forEach((btn) => {
    btn.onclick = () => showTab(btn.dataset.tab, ctx);
  });

  bindDrag(sheetEl.querySelector('.sheet-handle-row'));
  showTab('ideas', ctx);
}

export function closeSheet() {
  if (!sheetEl) return;
  const el = sheetEl;
  sheetEl = null;
  el.classList.remove('open');
  setTimeout(() => el.remove(), 300);
}

async function showTab(tabId, ctx) {
  if (!sheetEl) return;
  sheetEl.querySelectorAll('.sheet-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
  const c = sheetEl.querySelector('.sheet-content');
  c.innerHTML = '<div style="color:var(--text-3);text-align:center;padding:20px">กำลังโหลด…</div>';

  if (tabId === 'ideas') {
    const ideas = await listIdeas(ctx.storyId);
    const order = { chosen: 0, candidate: 1, archived: 2 };
    ideas.sort((a, b) => (order[a.status] ?? 1) - (order[b.status] ?? 1));
    c.innerHTML = ideas.length
      ? ideas.map((i) => `
        <div class="sheet-item">
          <div class="t"><span style="color:${i.color}">●</span> ${esc(i.title || 'ไม่มีชื่อ')} ${i.status === 'chosen' ? '<span class="idea-status st-chosen">เลือกใช้</span>' : ''}</div>
          <div class="d">${esc(i.content || '')}</div>
        </div>`).join('')
      : empty('ยังไม่มีไอเดีย — เพิ่มได้ที่แท็บ "พล็อต"');
  } else if (tabId === 'chars') {
    const chars = await listCharacters(ctx.storyId);
    if (!chars.length) { c.innerHTML = empty('ยังไม่มีตัวละคร — เพิ่มได้ที่แท็บ "โลก"'); return; }
    c.innerHTML = chars.map((ch) => `
      <div class="sheet-item" data-cid="${ch.id}">
        <div class="t"><span style="color:${ch.color}">●</span> ${esc(ch.name || 'ไม่มีชื่อ')}</div>
        <div class="d" data-phases="${ch.id}">แตะเพื่อดูรายละเอียด…</div>
      </div>`).join('');
    c.querySelectorAll('.sheet-item').forEach((item) => {
      let loaded = false;
      item.onclick = async () => {
        if (loaded) return;
        loaded = true;
        const ch = chars.find((x) => x.id === item.dataset.cid);
        const target = item.querySelector('[data-phases]');
        const phases = await listPhases(item.dataset.cid);
        target.innerHTML = '';
        // การ์ดข้อมูลตัวละคร
        const fields = [...(ctx.story?.charFields || ['อายุ', 'บทบาท']), ...(ch.extraFields || [])];
        const infoRows = [...new Set(fields)]
          .map((f) => ({ f, v: (ch.info || {})[f] }))
          .filter((x) => x.v && x.v.trim());
        if (infoRows.length) {
          const info = document.createElement('div');
          info.style.cssText = 'margin:6px 0 4px;font-size:13px';
          info.innerHTML = infoRows.map((x) => `<div><b style="color:var(--text-3);font-weight:600">${esc(x.f)}:</b> ${esc(x.v)}</div>`).join('');
          target.appendChild(info);
        }
        if (!infoRows.length && !phases.length) { target.textContent = 'ยังไม่มีข้อมูล'; return; }
        for (const p of phases) {
          const url = p.imageId ? await imageUrl(p.imageId) : null;
          const div = document.createElement('div');
          div.style.cssText = 'display:flex;gap:8px;margin:7px 0;align-items:flex-start';
          div.innerHTML = `
            ${url ? `<img src="${url}" style="width:44px;height:44px;border-radius:8px;object-fit:cover;flex:none">` : ''}
            <div><b style="font-size:13px">${esc(p.label || '')}</b><div style="white-space:pre-wrap">${esc(p.description || '')}</div></div>`;
          target.appendChild(div);
        }
      };
    });
  } else if (tabId === 'world') {
    const notes = await listWorldNotes(ctx.storyId);
    c.innerHTML = notes.length
      ? notes.map((n) => {
        const cat = WN_CATS[n.category] || WN_CATS.other;
        return `
        <div class="sheet-item">
          <div class="t">${esc(n.title || 'ไม่มีชื่อ')} <span class="idea-status st-archived" style="margin-left:auto">${cat.short}</span></div>
          <div class="d">${esc(n.content || '')}</div>
        </div>`;
      }).join('')
      : empty('ยังไม่มีข้อมูลโลก — เพิ่มได้ที่แท็บ โลก › 🌍 โลก');
  } else if (tabId === 'timeline') {
    const [events, places, chars] = await Promise.all([listEvents(ctx.storyId), listPlaces(ctx.storyId), listCharacters(ctx.storyId)]);
    const placeName = (id) => places.find((p) => p.id === id)?.name;
    const charName = (id) => chars.find((p) => p.id === id);
    c.innerHTML = events.length
      ? events.map((ev) => `
        <div class="sheet-item">
          <div class="t">${ev.timeLabel ? `<span style="color:var(--accent);font-size:12px">${esc(ev.timeLabel)}</span>` : ''} ${esc(ev.title || '')}</div>
          <div class="d">${esc(ev.description || '')}</div>
          <div class="tl-chips" style="margin-top:5px">
            ${placeName(ev.placeId) ? `<span class="mini-chip">📍 ${esc(placeName(ev.placeId))}</span>` : ''}
            ${(ev.characterIds || []).map((cid) => { const ch = charName(cid); return ch ? `<span class="mini-chip"><span class="dot" style="background:${ch.color}"></span>${esc(ch.name)}</span>` : ''; }).join('')}
          </div>
        </div>`).join('')
      : empty('ยังไม่มีเหตุการณ์ — เพิ่มได้ที่ พล็อต › ไทม์ไลน์');
  } else if (tabId === 'chapters') {
    const chapters = await listChapters(ctx.storyId);
    if (!chapters.length) { c.innerHTML = empty('ยังไม่มีตอน'); return; }
    c.innerHTML = chapters.map((ch, i) => `
      <div class="sheet-item" data-ch="${ch.id}" style="cursor:pointer">
        <div class="t">${i + 1}. ${esc(ch.title)} <span style="margin-left:auto;font-weight:400;font-size:12px;color:var(--text-3)">${fmtNum(ch.wordCount)} คำ</span></div>
      </div>`).join('');
    c.querySelectorAll('[data-ch]').forEach((item) => {
      item.onclick = () => {
        const ch = chapters.find((x) => x.id === item.dataset.ch);
        c.innerHTML = `
          <button class="btn btn-ghost btn-sm" id="back-ch">‹ กลับ</button>
          <h3 style="margin:10px 0 8px">${esc(ch.title)}</h3>
          <div style="white-space:pre-wrap;font-size:15px;line-height:1.85">${esc(ch.content || 'ยังไม่มีเนื้อหา')}</div>`;
        c.querySelector('#back-ch').onclick = () => showTab('chapters', ctx);
      };
    });
  }
}

function empty(msg) {
  return `<div style="color:var(--text-3);text-align:center;padding:26px 10px;font-size:13.5px">${msg}</div>`;
}

// ลาก handle: ขึ้น = ขยายสูง, ลง = ย่อ/ปิด
function bindDrag(handle) {
  let startY = 0, dragging = false;
  handle.addEventListener('touchstart', (e) => {
    if (e.target.closest('.sheet-close')) return;
    startY = e.touches[0].clientY;
    dragging = true;
  }, { passive: true });
  handle.addEventListener('touchmove', (e) => {
    if (!dragging || !sheetEl) return;
    const dy = e.touches[0].clientY - startY;
    if (dy > 0) sheetEl.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  handle.addEventListener('touchend', (e) => {
    if (!dragging || !sheetEl) return;
    dragging = false;
    const dy = e.changedTouches[0].clientY - startY;
    sheetEl.style.transform = '';
    if (dy > 90) closeSheet();
    else if (dy < -50) sheetEl.classList.add('tall');
    else if (dy > 30) sheetEl.classList.remove('tall');
  });
  // เดสก์ท็อป: คลิก handle สลับสูง/เตี้ย
  handle.addEventListener('dblclick', () => sheetEl && sheetEl.classList.toggle('tall'));
}
