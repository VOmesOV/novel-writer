// timeline.js — ไทม์ไลน์เหตุการณ์: อะไรเกิดขึ้น เมื่อไร ที่ไหน ใครเกี่ยวข้อง
import { listEvents, createEvent, put, trashItem, listPlaces, listCharacters, dbBulkPut } from '../store.js';
import { esc, openModal, confirmDialog, toast } from './components.js';

export async function render(host, ctx) {
  const [events, places, chars] = await Promise.all([
    listEvents(ctx.storyId), listPlaces(ctx.storyId), listCharacters(ctx.storyId),
  ]);
  const placeOf = (id) => places.find((p) => p.id === id);
  const charOf = (id) => chars.find((c) => c.id === id);

  host.innerHTML = `
    ${events.length ? `<div class="tl-wrap">
      ${events.map((ev, i) => `
        <div class="card tl-item" data-id="${ev.id}">
          ${ev.timeLabel ? `<div class="tl-time">⏱ ${esc(ev.timeLabel)}</div>` : ''}
          <div class="tl-title">${esc(ev.title || 'ไม่มีชื่อเหตุการณ์')}</div>
          ${ev.description ? `<div class="tl-desc">${esc(ev.description)}</div>` : ''}
          <div class="tl-chips">
            ${placeOf(ev.placeId) ? `<span class="mini-chip">📍 ${esc(placeOf(ev.placeId).name)}</span>` : ''}
            ${(ev.characterIds || []).map((cid) => {
              const c = charOf(cid);
              return c ? `<span class="mini-chip"><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</span>` : '';
            }).join('')}
          </div>
        </div>`).join('')}
    </div>` : `
    <div class="empty-state"><div class="big">⏱</div>
      <p>วางลำดับเหตุการณ์ของเรื่อง<br>อะไรเกิดขึ้น · เมื่อไร · ที่ไหน · ใครอยู่ในเหตุการณ์</p></div>`}
    <button class="btn btn-primary btn-block" id="btn-add-ev">+ เพิ่มเหตุการณ์</button>`;

  host.querySelector('#btn-add-ev').onclick = () => editEventModal(null, events, places, chars, ctx, () => render(host, ctx));
  host.querySelectorAll('.tl-item').forEach((card) => {
    card.onclick = () => {
      const ev = events.find((e) => e.id === card.dataset.id);
      editEventModal(ev, events, places, chars, ctx, () => render(host, ctx));
    };
  });
}

function editEventModal(ev, events, places, chars, ctx, onDone) {
  const isNew = !ev;
  openModal({
    title: isNew ? 'เพิ่มเหตุการณ์' : 'แก้ไขเหตุการณ์',
    render: (body, close) => {
      const data = ev || { title: '', description: '', timeLabel: '', placeId: null, characterIds: [] };
      body.innerHTML = `
        <div class="field"><label>เหตุการณ์</label>
          <input class="input" id="e-title" value="${esc(data.title)}" placeholder="เช่น พระเอกพบนางเอกครั้งแรก"></div>
        <div class="field"><label>เมื่อไร (เขียนอิสระ)</label>
          <input class="input" id="e-time" value="${esc(data.timeLabel)}" placeholder="เช่น ปี 1 ฤดูหนาว / ตอนที่ 3 / วัยเด็ก"></div>
        <div class="field"><label>รายละเอียด</label>
          <textarea class="textarea" id="e-desc" rows="4">${esc(data.description)}</textarea></div>
        <div class="field"><label>ที่ไหน</label>
          <select class="select" id="e-place">
            <option value="">— ไม่ระบุ —</option>
            ${places.map((p) => `<option value="${p.id}" ${p.id === data.placeId ? 'selected' : ''}>${esc(p.name || 'ไม่มีชื่อ')}</option>`).join('')}
          </select>
          ${places.length ? '' : '<div style="font-size:12px;color:var(--text-3);margin-top:4px">เพิ่มสถานที่ได้ที่แท็บ ตัวละคร › สถานที่</div>'}</div>
        <div class="field"><label>ใครเกี่ยวข้อง</label>
          <div id="e-chars" style="display:flex;flex-wrap:wrap;gap:7px">
            ${chars.length ? chars.map((c) => `
              <button type="button" class="chip ${data.characterIds?.includes(c.id) ? 'active' : ''}" data-cid="${c.id}">
                <span style="color:${c.color}">●</span> ${esc(c.name || 'ไม่มีชื่อ')}
              </button>`).join('') : '<div style="font-size:12px;color:var(--text-3)">ยังไม่มีตัวละคร — เพิ่มได้ที่แท็บ ตัวละคร</div>'}
          </div></div>
        <button class="btn btn-primary btn-block" id="e-save">บันทึก</button>
        ${isNew ? '' : `
          <div style="display:flex;gap:8px;margin-top:8px">
            <button class="btn btn-ghost btn-sm" id="e-up" style="flex:1">⬆️ ย้ายขึ้น</button>
            <button class="btn btn-ghost btn-sm" id="e-down" style="flex:1">⬇️ ย้ายลง</button>
          </div>
          <button class="btn btn-ghost btn-block" id="e-del" style="margin-top:8px;color:var(--danger)">ลบเหตุการณ์</button>`}`;

      const selectedChars = new Set(data.characterIds || []);
      body.querySelectorAll('#e-chars .chip').forEach((chip) => {
        chip.onclick = () => {
          const id = chip.dataset.cid;
          if (selectedChars.has(id)) selectedChars.delete(id);
          else selectedChars.add(id);
          chip.classList.toggle('active');
        };
      });

      body.querySelector('#e-save').onclick = async () => {
        const patch = {
          title: body.querySelector('#e-title').value.trim(),
          timeLabel: body.querySelector('#e-time').value.trim(),
          description: body.querySelector('#e-desc').value,
          placeId: body.querySelector('#e-place').value || null,
          characterIds: [...selectedChars],
        };
        if (isNew) await createEvent(ctx.storyId, patch);
        else { Object.assign(ev, patch); await put('events', ev); }
        close();
        onDone();
      };

      if (!isNew) {
        const move = async (dir) => {
          const i = events.indexOf(ev);
          const j = i + dir;
          if (j < 0 || j >= events.length) return;
          [events[i], events[j]] = [events[j], events[i]];
          events.forEach((e, idx) => { e.order = idx; });
          await dbBulkPut('events', events);
          close();
          onDone();
        };
        body.querySelector('#e-up').onclick = () => move(-1);
        body.querySelector('#e-down').onclick = () => move(1);
        body.querySelector('#e-del').onclick = async () => {
          const ok = await confirmDialog('ลบเหตุการณ์นี้? กู้คืนได้จากถังขยะภายใน 30 วัน', { okText: 'ลบ', danger: true });
          if (!ok) return;
          await trashItem('events', ev);
          close();
          toast('ลบแล้ว');
          onDone();
        };
      }
    },
  });
}
