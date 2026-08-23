// worldnotes.js — ข้อมูลโลกของเรื่อง: กฎของโลก ระบบพลัง ประวัติศาสตร์ ฉากหลัง ฯลฯ
import { listWorldNotes, createWorldNote, put, trashItem } from '../store.js';
import { esc, openModal, confirmDialog, toast } from './components.js';

export const WN_CATS = {
  rule: { label: '⚖️ กฎของโลก', short: 'กฎของโลก' },
  power: { label: '✨ พลัง / เวทมนตร์', short: 'พลัง/เวทมนตร์' },
  history: { label: '📜 ประวัติศาสตร์ / เหตุการณ์', short: 'ประวัติศาสตร์' },
  society: { label: '🏛 สังคม / ฉากหลัง', short: 'สังคม/ฉากหลัง' },
  other: { label: '📝 อื่น ๆ', short: 'อื่น ๆ' },
};

let filter = 'all';

export async function render(host, ctx) {
  const notes = await listWorldNotes(ctx.storyId);
  const filtered = filter === 'all' ? notes : notes.filter((n) => (n.category || 'other') === filter);

  host.innerHTML = `
    <div class="filter-row">
      <button class="chip ${filter === 'all' ? 'active' : ''}" data-f="all">ทั้งหมด</button>
      ${Object.entries(WN_CATS).map(([k, c]) =>
        `<button class="chip ${filter === k ? 'active' : ''}" data-f="${k}">${c.label}</button>`).join('')}
    </div>
    ${filtered.length ? filtered.map((n) => {
      const cat = WN_CATS[n.category] || WN_CATS.other;
      return `
      <div class="card wn-card" data-id="${n.id}">
        <div class="wn-head">
          <div class="wn-title">${esc(n.title || 'ไม่มีชื่อ')}</div>
          <span class="wn-cat">${cat.label}</span>
        </div>
        <div class="wn-content">${esc(n.content || '')}</div>
      </div>`;
    }).join('') : `
      <div class="empty-state"><div class="big">🌍</div>
        <p>เก็บกฎของโลก ระบบพลัง/เวทมนตร์ ระดับพลัง<br>ประวัติศาสตร์ และฉากหลังของเรื่องไว้ที่นี่<br>เปิดดูระหว่างเขียนได้จากปุ่มโน้ต 📌</p></div>`}
    <button class="btn btn-primary btn-block" id="btn-add-wn">+ เพิ่มข้อมูลโลก</button>`;

  host.querySelectorAll('[data-f]').forEach((chip) => {
    chip.onclick = () => { filter = chip.dataset.f; render(host, ctx); };
  });
  host.querySelector('#btn-add-wn').onclick = () => editNoteModal(null, ctx, () => render(host, ctx));
  host.querySelectorAll('.wn-card').forEach((card) => {
    card.onclick = () => {
      const n = notes.find((x) => x.id === card.dataset.id);
      editNoteModal(n, ctx, () => render(host, ctx));
    };
  });
}

function editNoteModal(note, ctx, onDone) {
  const isNew = !note;
  openModal({
    title: isNew ? 'เพิ่มข้อมูลโลก' : 'แก้ไขข้อมูลโลก',
    render: (body, close) => {
      const data = note || { title: '', content: '', category: filter !== 'all' ? filter : 'rule' };
      body.innerHTML = `
        <div class="field"><label>หัวข้อ</label>
          <input class="input" id="w-title" value="${esc(data.title)}" placeholder="เช่น ระดับพลังเวทมนตร์ / กฎการใช้เวท"></div>
        <div class="field"><label>หมวด</label>
          <div class="filter-row" id="w-cat" style="padding-bottom:2px">
            ${Object.entries(WN_CATS).map(([k, c]) =>
              `<button type="button" class="chip ${(data.category || 'other') === k ? 'active' : ''}" data-c="${k}">${c.label}</button>`).join('')}
          </div></div>
        <div class="field"><label>รายละเอียด</label>
          <textarea class="textarea" id="w-content" rows="8" placeholder="เช่น ระดับพลังแบ่งเป็น 7 ขั้น… เงื่อนไข ข้อจำกัด ราคาที่ต้องจ่าย…">${esc(data.content)}</textarea></div>
        <button class="btn btn-primary btn-block" id="w-save">บันทึก</button>
        ${isNew ? '' : '<button class="btn btn-ghost btn-block" id="w-del" style="margin-top:8px;color:var(--danger)">ลบ (ลงถังขยะ)</button>'}`;

      let category = data.category || 'other';
      body.querySelectorAll('#w-cat .chip').forEach((c) => {
        c.onclick = () => {
          body.querySelectorAll('#w-cat .chip').forEach((x) => x.classList.remove('active'));
          c.classList.add('active');
          category = c.dataset.c;
        };
      });

      body.querySelector('#w-save').onclick = async () => {
        const title = body.querySelector('#w-title').value.trim();
        const content = body.querySelector('#w-content').value;
        if (!title && !content.trim()) { toast('ใส่หัวข้อหรือรายละเอียดก่อนนะ'); return; }
        if (isNew) await createWorldNote(ctx.storyId, { title, content, category });
        else { Object.assign(note, { title, content, category, updatedAt: Date.now() }); await put('worldNotes', note); }
        close();
        onDone();
      };

      const del = body.querySelector('#w-del');
      if (del) del.onclick = async () => {
        const ok = await confirmDialog('ลบข้อมูลนี้? กู้คืนได้จากถังขยะภายใน 30 วัน', { okText: 'ลบ', danger: true });
        if (!ok) return;
        await trashItem('worldNotes', note);
        close();
        onDone();
      };
    },
  });
}
