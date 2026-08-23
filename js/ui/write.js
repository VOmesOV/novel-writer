// write.js — หน้าเขียน: ทุกตอนอยู่บนจอเดียว ยุบ/กางได้ นับคำรายตอน autosave
import { listChapters, createChapter, saveChapter, trashItem, saveVersion, autoSnapshot, getSettings, saveSettings, dbBulkPut } from '../store.js';
import { countWords, fmtNum } from '../wordcount.js';
import { esc, debounce, toast, actionSheet, confirmDialog, downloadFile, copyText, fmtDate } from './components.js';
import { openSheet } from './sheet.js';
import { openVersionsModal } from './versions.js';

let chapters = [];
let expandedId = null;
let autoIndent = true;

export async function render(main, ctx) {
  chapters = await listChapters(ctx.storyId);
  const settings = await getSettings();
  autoIndent = settings.autoIndent !== false; // default: เปิด
  expandedId = (settings.expandedChapters || {})[ctx.storyId] || null;
  if (expandedId && !chapters.some((c) => c.id === expandedId)) expandedId = null;

  main.innerHTML = `
    <div class="write-topbar">
      <span>ทั้งเรื่อง <span class="total" id="total-wc"></span> คำ · ${chapters.length} ตอน</span>
      <span class="save-status" id="save-status"></span>
    </div>
    <div id="chapter-list"></div>
    <button class="btn btn-soft btn-block add-chapter" id="btn-add-chapter">+ เพิ่มตอนใหม่</button>
    <button class="fab-note" id="fab-note" aria-label="เปิดโน้ต">📌</button>
  `;

  renderList(main, ctx);
  updateTotal(main);

  main.querySelector('#btn-add-chapter').onclick = async () => {
    const ch = await createChapter(ctx.storyId);
    chapters.push(ch);
    expandedId = ch.id;
    await rememberExpanded(ctx.storyId);
    renderList(main, ctx);
    updateTotal(main);
    const el = main.querySelector(`[data-chid="${ch.id}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const t = el.querySelector('.chapter-title-input');
      if (t) { t.focus(); t.select(); }
    }
  };

  main.querySelector('#fab-note').onclick = () => openSheet(ctx);

  // ซ่อน tab bar ตอนพิมพ์ ให้จอโล่งขึ้น
  main.addEventListener('focusin', (e) => {
    if (e.target.classList.contains('chapter-textarea')) document.body.classList.add('typing');
  });
  main.addEventListener('focusout', (e) => {
    if (e.target.classList.contains('chapter-textarea')) document.body.classList.remove('typing');
  });
}

async function rememberExpanded(storyId) {
  const s = await getSettings();
  const map = s.expandedChapters || {};
  map[storyId] = expandedId;
  await saveSettings({ expandedChapters: map });
}

function renderList(main, ctx) {
  const list = main.querySelector('#chapter-list');
  if (!chapters.length) {
    list.innerHTML = `<div class="empty-state"><div class="big">✍️</div><p>ยังไม่มีตอน กด "เพิ่มตอนใหม่" เพื่อเริ่มเขียน</p></div>`;
    return;
  }
  list.innerHTML = chapters.map((ch, i) => {
    const preview = (ch.content || '').trim().split('\n').find((l) => l.trim()) || 'ยังไม่มีเนื้อหา…';
    const expanded = ch.id === expandedId;
    return `
    <div class="card chapter ${expanded ? 'expanded' : ''}" data-chid="${ch.id}">
      <div class="chapter-head">
        <span class="chapter-num">${i + 1}</span>
        <span class="chapter-title-txt">${ch.status === 'done' ? '<span class="done-mark">✔</span> ' : ''}${esc(ch.title)}</span>
        <span class="chapter-wc" data-wc>${fmtNum(ch.wordCount)} คำ</span>
        <button class="icon-btn ch-menu" data-chid="${ch.id}" style="width:30px;height:30px">⋯</button>
      </div>
      <div class="chapter-preview">${esc(preview)}</div>
      <div class="chapter-body">
        <input class="chapter-title-input" value="${esc(ch.title)}" placeholder="ชื่อตอน">
        <div class="chapter-meta">
          <span data-wc2>${fmtNum(ch.wordCount)} คำ</span>
          <span>·</span><span>แก้ล่าสุด ${fmtDate(ch.updatedAt)}</span>
          <span class="spacer"></span>
        </div>
        <textarea class="chapter-textarea" placeholder="เริ่มเขียนตรงนี้…"></textarea>
      </div>
    </div>`;
  }).join('');

  chapters.forEach((ch) => {
    const el = list.querySelector(`[data-chid="${ch.id}"]`);
    bindChapter(el, ch, main, ctx);
  });
}

function bindChapter(el, ch, main, ctx) {
  const head = el.querySelector('.chapter-head');
  const ta = el.querySelector('.chapter-textarea');
  const titleInput = el.querySelector('.chapter-title-input');
  const wcEl = el.querySelector('[data-wc]');
  const wc2El = el.querySelector('[data-wc2]');
  const status = main.querySelector('#save-status');

  if (ch.id === expandedId) {
    ta.value = ch.content || '';
    requestAnimationFrame(() => autoGrow(ta));
  }

  const contentAtExpand = ch.content || '';

  // แตะหัวตอน = ยุบ/กาง (accordion: กางทีละตอน)
  head.addEventListener('click', async (e) => {
    if (e.target.closest('.ch-menu')) return;
    expandedId = expandedId === ch.id ? null : ch.id;
    await rememberExpanded(ctx.storyId);
    renderList(main, ctx);
    if (expandedId) {
      const opened = main.querySelector(`[data-chid="${ch.id}"]`);
      if (opened) setTimeout(() => opened.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
  });

  const doSave = debounce(async () => {
    await saveChapter(ch);
    status.textContent = 'บันทึกแล้ว ✓';
    status.classList.add('saved');
  }, 600);

  const doCount = debounce(() => {
    const n = countWords(ch.content);
    ch.wordCount = n;
    wcEl.textContent = `${fmtNum(n)} คำ`;
    if (wc2El) wc2El.textContent = `${fmtNum(n)} คำ`;
    updateTotal(main);
  }, 400);

  ta.addEventListener('input', () => {
    autoSnapshot(ch, contentAtExpand); // snapshot ก่อนแก้ครั้งแรกของวัน
    ch.content = ta.value;
    autoGrow(ta);
    status.textContent = 'กำลังบันทึก…';
    status.classList.remove('saved');
    doCount();
    doSave();
  });

  // ขึ้นบรรทัดใหม่ = ย่อหน้าให้อัตโนมัติ (แท็บ 1 ตัว ลบเองได้ / ปิดได้ในแท็บ อื่น ๆ)
  ta.addEventListener('keydown', (e) => {
    if (!autoIndent || e.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      ta.setRangeText('\n\t', ta.selectionStart, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (ta.value === '' && e.key.length === 1) {
      // ตัวอักษรแรกของตอนที่ยังว่าง: ย่อหน้าแรกให้ด้วย
      ta.setRangeText('\t', 0, 0, 'end');
    }
  });

  titleInput.addEventListener('input', () => {
    ch.title = titleInput.value;
    const txt = el.querySelector('.chapter-title-txt');
    txt.innerHTML = (ch.status === 'done' ? '<span class="done-mark">✔</span> ' : '') + esc(ch.title || 'ไม่มีชื่อ');
    status.textContent = 'กำลังบันทึก…';
    status.classList.remove('saved');
    doSave();
  });

  el.querySelector('.ch-menu').onclick = () => chapterMenu(ch, main, ctx);
}

async function chapterMenu(ch, main, ctx) {
  const act = await actionSheet([
    { label: 'คัดลอกทั้งตอน', icon: '📋' },
    { label: 'แชร์ / ส่งออกตอนนี้', icon: '📤' },
    { label: 'ดาวน์โหลดเป็น .txt', icon: '💾' },
    { label: 'บันทึกเวอร์ชันตอนนี้', icon: '🕐' },
    { label: 'ดูประวัติเวอร์ชัน', icon: '📜' },
    { label: ch.status === 'done' ? 'ทำเครื่องหมายเป็นฉบับร่าง' : 'ทำเครื่องหมายว่าเขียนจบ', icon: ch.status === 'done' ? '📝' : '✅' },
    { label: 'ย้ายขึ้น', icon: '⬆️' },
    { label: 'ย้ายลง', icon: '⬇️' },
    { label: 'ลบตอน (ลงถังขยะ)', icon: '🗑️', danger: true },
  ]);
  if (!act) return;
  const text = `${ch.title}\n\n${ch.content || ''}`;

  if (act.label === 'คัดลอกทั้งตอน') {
    await copyText(text);
    toast('คัดลอกแล้ว');
  } else if (act.label.startsWith('แชร์')) {
    if (navigator.share) {
      try { await navigator.share({ title: ch.title, text }); } catch {}
    } else {
      await copyText(text);
      toast('เครื่องนี้แชร์ไม่ได้ คัดลอกให้แล้ว');
    }
  } else if (act.label.startsWith('ดาวน์โหลด')) {
    downloadFile(`${sanitize(ctx.story.title)} - ${sanitize(ch.title)}.txt`, text);
  } else if (act.label === 'บันทึกเวอร์ชันตอนนี้') {
    await saveVersion(ch, 'บันทึกเอง');
    toast('บันทึกเวอร์ชันแล้ว');
  } else if (act.label === 'ดูประวัติเวอร์ชัน') {
    openVersionsModal(ch, async () => {
      await saveChapter(ch);
      renderList(main, ctx);
      updateTotal(main);
    });
  } else if (act.label.startsWith('ทำเครื่องหมาย')) {
    ch.status = ch.status === 'done' ? 'draft' : 'done';
    await saveChapter(ch);
    renderList(main, ctx);
  } else if (act.label === 'ย้ายขึ้น' || act.label === 'ย้ายลง') {
    const i = chapters.indexOf(ch);
    const j = act.label === 'ย้ายขึ้น' ? i - 1 : i + 1;
    if (j < 0 || j >= chapters.length) return;
    [chapters[i], chapters[j]] = [chapters[j], chapters[i]];
    chapters.forEach((c, idx) => { c.order = idx; });
    await dbBulkPut('chapters', chapters);
    renderList(main, ctx);
  } else if (act.label.startsWith('ลบตอน')) {
    const ok = await confirmDialog(`ลบ "${ch.title}" ?\nจะย้ายลงถังขยะ กู้คืนได้ภายใน 30 วัน`, { okText: 'ลบ', danger: true });
    if (!ok) return;
    await trashItem('chapters', ch);
    chapters = chapters.filter((c) => c.id !== ch.id);
    if (expandedId === ch.id) expandedId = null;
    renderList(main, ctx);
    updateTotal(main);
    toast('ย้ายลงถังขยะแล้ว');
  }
}

function updateTotal(main) {
  const total = chapters.reduce((s, c) => s + (c.wordCount || 0), 0);
  const el = main.querySelector('#total-wc');
  if (el) el.textContent = fmtNum(total);
}

function autoGrow(ta) {
  ta.style.height = 'auto';
  ta.style.height = ta.scrollHeight + 'px';
}

function sanitize(name) {
  return (name || 'ไม่มีชื่อ').replace(/[\\/:*?"<>|]/g, '_');
}
