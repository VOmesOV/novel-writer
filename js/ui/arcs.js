// arcs.js — อาร์ค: แบ่งเรื่องเป็นช่วง ๆ (เปิดเรื่อง → ปม → ไคลแมกซ์ …)
// อาร์ค = "ช่วงไหนของเรื่อง" เรียงต่อกัน — ต่างจากสายเรื่องที่เป็น "ฝั่งไหน/ใคร" เดินคู่ขนานกัน
import { listEvents, listChapters, saveStory, uid, dbBulkPut } from '../store.js';
import { esc, openModal, confirmDialog, toast, PALETTE, colorPickerHtml, bindColorPicker } from './components.js';

export const arcsOf = (ctx) => ctx.story.arcs || [];
export const arcById = (ctx, id) => (id ? arcsOf(ctx).find((a) => a.id === id) : null);

export async function render(host, ctx) {
  const [events, chapters] = await Promise.all([listEvents(ctx.storyId), listChapters(ctx.storyId)]);
  const arcs = arcsOf(ctx);
  const countEv = (id) => events.filter((e) => e.arcId === id).length;
  const countCh = (id) => chapters.filter((c) => c.arcId === id).length;
  const looseEv = events.filter((e) => !e.arcId).length;
  const looseCh = chapters.filter((c) => !c.arcId).length;

  host.innerHTML = `
    <p class="view-note">แบ่งเรื่องเป็นช่วง ๆ ตามลำดับ แล้วผูกเหตุการณ์กับตอนเข้าอาร์ค —
      เวลานั่งเขียนจะเห็นว่าตอนนี้อยู่อาร์คไหน ต้องพาเรื่องไปทางไหน</p>
    ${arcs.length ? arcs.map((a, i) => `
      <div class="card arc-card" data-id="${a.id}" style="border-left-color:${a.color}">
        <div class="arc-head">
          <span class="arc-num" style="background:${a.color}">${i + 1}</span>
          <div class="arc-name">${esc(a.name)}</div>
          <span style="color:var(--text-3)">›</span>
        </div>
        ${a.summary ? `<div class="arc-summary">${esc(a.summary)}</div>`
                    : '<div class="arc-summary empty">ยังไม่ได้สรุปว่าอาร์คนี้เกิดอะไรขึ้น</div>'}
        <div class="tl-chips">
          <span class="mini-chip">⏱ ${countEv(a.id)} เหตุการณ์</span>
          <span class="mini-chip">📄 ${countCh(a.id)} ตอน</span>
        </div>
      </div>`).join('') : `
      <div class="empty-state"><div class="big">📚</div>
        <p>ยังไม่มีอาร์ค<br>ลองแบ่งเป็น "เปิดเรื่อง" → "ปมเริ่มก่อตัว" → "ไคลแมกซ์" → "คลี่คลาย"</p></div>`}
    ${(looseEv || looseCh) ? `<div class="arc-loose">ยังไม่เข้าอาร์ค: ${looseEv} เหตุการณ์ · ${looseCh} ตอน</div>` : ''}
    <div style="display:flex;gap:8px;margin-top:10px">
      <input class="input" id="a-new" placeholder="ชื่ออาร์คใหม่ เช่น อาร์คสอบเลื่อนขั้น" style="flex:1">
      <button class="btn btn-primary" id="a-add">เพิ่ม</button>
    </div>`;

  const add = async (name) => {
    const n = (name || '').trim();
    if (!n) { toast('ใส่ชื่ออาร์คก่อนนะ'); return; }
    const list = arcsOf(ctx);
    list.push({ id: uid(), name: n, color: PALETTE[list.length % PALETTE.length], summary: '' });
    ctx.story.arcs = list;
    await saveStory(ctx.story);
    render(host, ctx);
  };
  host.querySelector('#a-add').onclick = () => add(host.querySelector('#a-new').value);
  host.querySelector('#a-new').onkeydown = (e) => { if (e.key === 'Enter') add(e.target.value); };
  host.querySelectorAll('.arc-card').forEach((card) => {
    card.onclick = () => editArcModal(arcById(ctx, card.dataset.id), ctx, () => render(host, ctx));
  });
}

function editArcModal(arc, ctx, onDone) {
  openModal({
    title: `อาร์ค: ${arc.name}`,
    full: true,
    onClose: onDone,
    render: async (body, close) => {
      const [events, chapters] = await Promise.all([listEvents(ctx.storyId), listChapters(ctx.storyId)]);
      const arcs = arcsOf(ctx);
      const i = arcs.findIndex((a) => a.id === arc.id);
      const other = (row) => (row.arcId && row.arcId !== arc.id ? '<span style="opacity:.55">(อาร์คอื่น)</span> ' : '');

      body.innerHTML = `
        <div class="field"><label>ชื่ออาร์ค</label>
          <input class="input" id="a-name" value="${esc(arc.name)}"></div>
        <div class="field"><label>สรุปอาร์คนี้ — เกิดเหตุการณ์แบบไหน จบลงยังไง</label>
          <textarea class="textarea" id="a-sum" rows="5"
            placeholder="เช่น พระเอกเข้าสำนัก เจอคู่แข่ง แพ้ครั้งแรก แล้วค้นพบว่าพลังตัวเองต่างจากคนอื่น จบอาร์คด้วยการสอบผ่านขั้นที่ 1">${esc(arc.summary || '')}</textarea></div>
        <div class="field"><label>สี</label>${colorPickerHtml(arc.color)}</div>

        <div class="section-title">เหตุการณ์ในอาร์คนี้</div>
        <div style="font-size:12px;color:var(--text-3);margin-bottom:8px">แตะเพื่อเพิ่ม/เอาออก</div>
        <div class="pick-wrap">${events.length ? events.map((e) => `
          <button type="button" class="chip ${e.arcId === arc.id ? 'active' : ''}" data-ev="${e.id}">
            ${other(e)}${esc(e.title || 'ไม่มีชื่อ')}
          </button>`).join('') : '<div class="pick-empty">ยังไม่มีเหตุการณ์</div>'}</div>

        <div class="section-title">ตอนในอาร์คนี้</div>
        <div class="pick-wrap">${chapters.length ? chapters.map((c) => `
          <button type="button" class="chip ${c.arcId === arc.id ? 'active' : ''}" data-ch="${c.id}">
            ${other(c)}${esc(c.title)}
          </button>`).join('') : '<div class="pick-empty">ยังไม่มีตอน</div>'}</div>

        <button class="btn btn-primary btn-block" id="a-save" style="margin-top:16px">บันทึก</button>
        <div style="display:flex;gap:8px;margin-top:8px">
          <button class="btn btn-ghost btn-sm" id="a-up" style="flex:1" ${i <= 0 ? 'disabled' : ''}>⬆️ ย้ายขึ้น</button>
          <button class="btn btn-ghost btn-sm" id="a-down" style="flex:1" ${i >= arcs.length - 1 ? 'disabled' : ''}>⬇️ ย้ายลง</button>
        </div>
        <button class="btn btn-ghost btn-block" id="a-del" style="margin-top:8px;color:var(--danger)">ลบอาร์คนี้ (เหตุการณ์และตอนไม่หาย)</button>`;

      let color = arc.color;
      bindColorPicker(body, (c) => { color = c; });
      const evSel = new Set(events.filter((e) => e.arcId === arc.id).map((e) => e.id));
      const chSel = new Set(chapters.filter((c) => c.arcId === arc.id).map((c) => c.id));
      const toggle = (btn, set, id) => {
        btn.classList.toggle('active');
        if (set.has(id)) set.delete(id); else set.add(id);
      };
      body.querySelectorAll('[data-ev]').forEach((b) => { b.onclick = () => toggle(b, evSel, b.dataset.ev); });
      body.querySelectorAll('[data-ch]').forEach((b) => { b.onclick = () => toggle(b, chSel, b.dataset.ch); });

      body.querySelector('#a-save').onclick = async () => {
        arc.name = body.querySelector('#a-name').value.trim() || arc.name;
        arc.summary = body.querySelector('#a-sum').value;
        arc.color = color;
        await saveStory(ctx.story);
        // เขียนกลับเฉพาะรายการที่สถานะเปลี่ยนจริง
        const evDirty = events.filter((e) => (evSel.has(e.id) ? e.arcId !== arc.id : e.arcId === arc.id));
        evDirty.forEach((e) => { e.arcId = evSel.has(e.id) ? arc.id : null; });
        const chDirty = chapters.filter((c) => (chSel.has(c.id) ? c.arcId !== arc.id : c.arcId === arc.id));
        chDirty.forEach((c) => { c.arcId = chSel.has(c.id) ? arc.id : null; });
        if (evDirty.length) await dbBulkPut('events', evDirty);
        if (chDirty.length) await dbBulkPut('chapters', chDirty);
        close();
      };

      const move = async (dir) => {
        const j = i + dir;
        if (j < 0 || j >= arcs.length) return;
        [arcs[i], arcs[j]] = [arcs[j], arcs[i]];
        ctx.story.arcs = arcs;
        await saveStory(ctx.story);
        close();
      };
      body.querySelector('#a-up').onclick = () => move(-1);
      body.querySelector('#a-down').onclick = () => move(1);

      body.querySelector('#a-del').onclick = async () => {
        const ok = await confirmDialog(`ลบอาร์ค "${arc.name}"?\nเหตุการณ์และตอนจะยังอยู่ครบ แค่ไม่มีอาร์คกำกับ`, { okText: 'ลบ', danger: true });
        if (!ok) return;
        ctx.story.arcs = arcs.filter((a) => a.id !== arc.id);
        await saveStory(ctx.story);
        const evDirty = events.filter((e) => e.arcId === arc.id);
        evDirty.forEach((e) => { e.arcId = null; });
        const chDirty = chapters.filter((c) => c.arcId === arc.id);
        chDirty.forEach((c) => { c.arcId = null; });
        if (evDirty.length) await dbBulkPut('events', evDirty);
        if (chDirty.length) await dbBulkPut('chapters', chDirty);
        close();
      };
    },
  });
}

// สร้างอาร์คจากไอเดียที่เลือกใช้แล้ว (เรียกจากหน้าไอเดีย)
export async function createArcFromIdea(ctx, idea) {
  const list = arcsOf(ctx);
  const name = idea.title || 'อาร์คใหม่';
  list.push({ id: uid(), name, color: idea.color || PALETTE[list.length % PALETTE.length], summary: idea.content || '' });
  ctx.story.arcs = list;
  await saveStory(ctx.story);
  toast(`สร้างอาร์ค "${name}" แล้ว — ไปใส่รายละเอียดต่อได้ที่แท็บ 📚 อาร์ค`);
}
