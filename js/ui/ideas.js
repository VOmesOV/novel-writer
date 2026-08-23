// ideas.js — แท็บพล็อต: การ์ดไอเดีย (+เปรียบเทียบ), ไทม์ไลน์, ผังความสัมพันธ์
import { listIdeas, createIdea, put, trashItem, getSettings, saveSettings } from '../store.js';
import { esc, toast, openModal, confirmDialog, colorPickerHtml, bindColorPicker } from './components.js';
import * as timeline from './timeline.js';
import * as eventmap from './eventmap.js';
import * as graph from './graph.js';
import * as arcs from './arcs.js';
import { createArcFromIdea } from './arcs.js';

const STATUS = {
  candidate: { label: '💡 กำลังพิจารณา', cls: 'st-candidate' },
  chosen: { label: '✅ เลือกใช้', cls: 'st-chosen' },
  archived: { label: '📦 พับเก็บ', cls: 'st-archived' },
};

let filter = 'all';
let compareMode = false;
let checked = new Set();

// มุมมองย่อยของแท็บพล็อต — เรียงจาก "คิด" → "วางโครง" → "ลงลำดับ" → "ดูความสัมพันธ์"
const VIEWS = [
  { id: 'cards', label: '💡 ไอเดีย' },
  { id: 'arcs', label: '📚 อาร์ค' },
  { id: 'timeline', label: '⏱ Timeline' },
  { id: 'map', label: '🕸 โครงสร้าง' },
  { id: 'graph', label: '👥 ความสัมพันธ์' },
];

// ของเดิมเคยซ่อนมุมมองโครงสร้างไว้ใต้ไทม์ไลน์ — ย้ายขึ้นมาเป็นระดับเดียวกัน
function resolveView(settings) {
  const v = settings.lastPlotView || 'cards';
  if (v === 'timeline' && settings.timelineMode === 'map') return 'map';
  return VIEWS.some((x) => x.id === v) ? v : 'cards';
}

export async function render(main, ctx) {
  const settings = await getSettings();
  const view = resolveView(settings);
  compareMode = false;
  checked = new Set();

  main.innerHTML = `
    <div class="view-nav">
      ${VIEWS.map((v) => `<button class="chip ${view === v.id ? 'active' : ''}" data-v="${v.id}">${v.label}</button>`).join('')}
    </div>
    <div id="plot-view"></div>`;

  main.querySelectorAll('[data-v]').forEach((btn) => {
    btn.onclick = async () => {
      main.querySelectorAll('[data-v]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      await saveSettings({ lastPlotView: btn.dataset.v });
      showView(btn.dataset.v, main, ctx);
      btn.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
    };
  });

  showView(view, main, ctx);
}

function showView(view, main, ctx) {
  const host = main.querySelector('#plot-view');
  host.innerHTML = '';
  if (view === 'cards') renderCards(host, ctx);
  else if (view === 'arcs') arcs.render(host, ctx);
  else if (view === 'timeline') timeline.render(host, ctx);
  else if (view === 'map') eventmap.render(host, ctx);
  else graph.render(host, ctx);
}

// ---------- มุมมองการ์ดไอเดีย ----------
async function renderCards(host, ctx) {
  const ideas = await listIdeas(ctx.storyId);
  const filtered = filter === 'all' ? ideas : ideas.filter((i) => i.status === filter);

  host.innerHTML = `
    <div class="filter-row">
      ${[['all', 'ทั้งหมด'], ['candidate', '💡 พิจารณา'], ['chosen', '✅ เลือกใช้'], ['archived', '📦 พับเก็บ']]
        .map(([k, l]) => `<button class="chip ${filter === k ? 'active' : ''}" data-f="${k}">${l}</button>`).join('')}
      <button class="chip ${compareMode ? 'active' : ''}" id="btn-compare-mode" style="margin-left:auto">⚖️ เปรียบเทียบ</button>
    </div>
    <div class="idea-grid ${compareMode ? 'compare-mode' : ''}" id="idea-list">
      ${filtered.length ? filtered.map(ideaCardHtml).join('') : `
        <div class="empty-state"><div class="big">💡</div>
        <p>จดไอเดีย พล็อต หรือแนวเรื่องที่คิดออก<br>มีหลายไอเดียก็จดไว้ก่อน แล้วค่อยเปรียบเทียบทีหลัง</p></div>`}
    </div>
    <button class="btn btn-primary btn-block" id="btn-add-idea" style="margin-top:8px">+ เพิ่มไอเดีย</button>
    <div class="compare-bar" id="compare-bar" hidden>
      <button class="btn btn-primary" id="btn-do-compare">เปรียบเทียบ (0)</button>
    </div>`;

  host.querySelectorAll('[data-f]').forEach((chip) => {
    chip.onclick = () => { filter = chip.dataset.f; renderCards(host, ctx); };
  });

  host.querySelector('#btn-compare-mode').onclick = () => {
    compareMode = !compareMode;
    checked.clear();
    renderCards(host, ctx);
    if (compareMode) toast('เลือกไอเดีย 2–3 อันเพื่อเปรียบเทียบ');
  };

  host.querySelector('#btn-add-idea').onclick = () => editIdeaModal(null, ctx, () => renderCards(host, ctx));

  host.querySelectorAll('.idea-card').forEach((card) => {
    card.onclick = () => {
      const idea = ideas.find((i) => i.id === card.dataset.id);
      if (compareMode) {
        if (checked.has(idea.id)) checked.delete(idea.id);
        else if (checked.size >= 3) { toast('เปรียบเทียบได้สูงสุด 3 อัน'); return; }
        else checked.add(idea.id);
        card.classList.toggle('checked', checked.has(idea.id));
        card.querySelector('.idea-check').textContent = checked.has(idea.id) ? '✓' : '';
        const bar = host.querySelector('#compare-bar');
        bar.hidden = checked.size < 2;
        host.querySelector('#btn-do-compare').textContent = `เปรียบเทียบ (${checked.size})`;
      } else {
        editIdeaModal(idea, ctx, () => renderCards(host, ctx));
      }
    };
  });

  host.querySelector('#btn-do-compare').onclick = () => {
    const sel = ideas.filter((i) => checked.has(i.id));
    openCompareView(sel, ctx, () => renderCards(host, ctx));
  };
}

function ideaCardHtml(idea) {
  const st = STATUS[idea.status] || STATUS.candidate;
  return `
  <div class="card idea-card" data-id="${idea.id}" style="border-left-color:${idea.color}">
    <div class="idea-head">
      <div class="idea-title">${esc(idea.title || 'ไม่มีชื่อ')}</div>
      <span class="idea-status ${st.cls}">${st.label}</span>
    </div>
    <div class="idea-content">${esc(idea.content || '')}</div>
    <div class="idea-check"></div>
  </div>`;
}

function editIdeaModal(idea, ctx, onDone) {
  const isNew = !idea;
  openModal({
    title: isNew ? 'เพิ่มไอเดีย' : 'แก้ไขไอเดีย',
    render: (body, close) => {
      const data = idea || { title: '', content: '', status: 'candidate', color: '#8b7cf6' };
      body.innerHTML = `
        <div class="field"><label>ชื่อไอเดีย</label>
          <input class="input" id="i-title" value="${esc(data.title)}" placeholder="เช่น พล็อต A: พระเอกย้อนเวลา"></div>
        <div class="field"><label>รายละเอียด</label>
          <textarea class="textarea" id="i-content" rows="7" placeholder="เนื้อเรื่องย่อ จุดเด่น ปมหลัก ตอนจบที่คิดไว้…">${esc(data.content)}</textarea></div>
        <div class="field"><label>สถานะ</label>
          <div class="seg" id="i-status">
            <button data-s="candidate" class="${data.status === 'candidate' ? 'active' : ''}">💡 พิจารณา</button>
            <button data-s="chosen" class="${data.status === 'chosen' ? 'active' : ''}">✅ เลือกใช้</button>
            <button data-s="archived" class="${data.status === 'archived' ? 'active' : ''}">📦 พับเก็บ</button>
          </div></div>
        <div class="field"><label>สี</label>${colorPickerHtml(data.color)}</div>
        <button class="btn btn-primary btn-block" id="i-save">บันทึก</button>
        ${isNew ? '' : `
          <button class="btn btn-soft btn-block" id="i-arc" style="margin-top:8px">📚 สร้างอาร์คจากไอเดียนี้</button>
          <button class="btn btn-ghost btn-block" id="i-del" style="margin-top:8px;color:var(--danger)">ลบไอเดีย (ลงถังขยะ)</button>`}`;

      let status = data.status, color = data.color;
      body.querySelectorAll('#i-status button').forEach((b) => {
        b.onclick = () => {
          body.querySelectorAll('#i-status button').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          status = b.dataset.s;
        };
      });
      bindColorPicker(body, (c) => { color = c; });

      body.querySelector('#i-save').onclick = async () => {
        const title = body.querySelector('#i-title').value.trim();
        const content = body.querySelector('#i-content').value;
        if (isNew) {
          await createIdea(ctx.storyId, { title, content, status, color });
        } else {
          Object.assign(idea, { title, content, status, color, updatedAt: Date.now() });
          await put('ideas', idea);
        }
        close();
        onDone();
      };

      const toArc = body.querySelector('#i-arc');
      if (toArc) toArc.onclick = async () => {
        const ok = await confirmDialog(
          `สร้างอาร์คจาก "${idea.title || 'ไม่มีชื่อ'}" ?\nจะคัดลอกชื่อกับรายละเอียดไปตั้งเป็นอาร์ค แล้วค่อยผูกเหตุการณ์/ตอนเข้าไปทีหลัง\n(ไอเดียเดิมยังอยู่ครบ)`,
          { okText: 'สร้างอาร์ค' }
        );
        if (!ok) return;
        await createArcFromIdea(ctx, idea);
        close();
        onDone();
      };

      const del = body.querySelector('#i-del');
      if (del) del.onclick = async () => {
        const ok = await confirmDialog('ลบไอเดียนี้? กู้คืนได้จากถังขยะภายใน 30 วัน', { okText: 'ลบ', danger: true });
        if (!ok) return;
        await trashItem('ideas', idea);
        close();
        onDone();
      };
    },
  });
}

// ---------- หน้าจอเปรียบเทียบ (swipe ซ้ายขวา) ----------
function openCompareView(ideas, ctx, onDone) {
  const view = document.createElement('div');
  view.className = 'compare-view';
  view.innerHTML = `
    <div class="compare-head">
      <div style="display:flex;align-items:center;gap:8px">
        <button class="icon-btn" id="cmp-close">✕</button>
        <b>เปรียบเทียบไอเดีย</b>
        <span style="font-size:12px;color:var(--text-3)">ปัดซ้าย-ขวาเพื่อสลับ</span>
      </div>
      <div class="compare-pills">
        ${ideas.map((i, n) => `<button class="chip" data-pill="${n}">${esc(i.title || 'ไม่มีชื่อ')}</button>`).join('')}
      </div>
    </div>
    <div class="compare-scroller">
      ${ideas.map((i) => `
        <div class="compare-pane">
          <h3 style="color:${i.color}">${esc(i.title || 'ไม่มีชื่อ')}</h3>
          <div class="body">${esc(i.content || 'ไม่มีรายละเอียด')}</div>
        </div>`).join('')}
    </div>
    <div class="compare-actions">
      <button class="btn btn-primary" id="cmp-choose">✅ เลือกใช้ไอเดียนี้</button>
    </div>`;
  document.body.appendChild(view);
  document.body.classList.add('no-scroll');

  const scroller = view.querySelector('.compare-scroller');
  const pills = [...view.querySelectorAll('[data-pill]')];
  const currentIndex = () => Math.round(scroller.scrollLeft / scroller.clientWidth);
  const updatePills = () => {
    const i = currentIndex();
    pills.forEach((p, n) => p.classList.toggle('active', n === i));
  };
  updatePills();
  scroller.addEventListener('scroll', () => requestAnimationFrame(updatePills), { passive: true });
  pills.forEach((p, n) => {
    p.onclick = () => scroller.scrollTo({ left: n * scroller.clientWidth, behavior: 'smooth' });
  });

  const closeView = () => {
    view.remove();
    document.body.classList.remove('no-scroll');
    onDone();
  };
  view.querySelector('#cmp-close').onclick = closeView;

  view.querySelector('#cmp-choose').onclick = async () => {
    const idea = ideas[currentIndex()];
    idea.status = 'chosen';
    idea.updatedAt = Date.now();
    await put('ideas', idea);
    toast(`เลือกใช้ "${idea.title || 'ไม่มีชื่อ'}" แล้ว`);
    closeView();
  };
}
