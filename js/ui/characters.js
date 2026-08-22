// characters.js — คลังตัวละคร (รูป + เวอร์ชันการเติบโต) และสถานที่
import {
  listCharacters, createCharacter, listPhases, createPhase, listPlaces, createPlace,
  put, trashItem, saveImage, imageUrl, deleteImage, dbBulkPut,
} from '../store.js';
import { esc, openModal, confirmDialog, toast, colorPickerHtml, bindColorPicker, actionSheet } from './components.js';
import { dbDelete } from '../db.js';

let tab = 'chars';

export async function render(main, ctx) {
  main.innerHTML = `
    <div class="seg" style="margin-bottom:14px">
      <button data-t="chars" class="${tab === 'chars' ? 'active' : ''}">👥 ตัวละคร</button>
      <button data-t="places" class="${tab === 'places' ? 'active' : ''}">🗺 สถานที่</button>
    </div>
    <div id="world-view"></div>`;
  main.querySelectorAll('.seg button').forEach((btn) => {
    btn.onclick = () => {
      tab = btn.dataset.t;
      main.querySelectorAll('.seg button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      show(main, ctx);
    };
  });
  show(main, ctx);
}

function show(main, ctx) {
  const host = main.querySelector('#world-view');
  host.innerHTML = '';
  if (tab === 'chars') renderChars(host, ctx);
  else renderPlaces(host, ctx);
}

// ---------- ตัวละคร ----------
async function renderChars(host, ctx) {
  const chars = await listCharacters(ctx.storyId);
  host.innerHTML = `
    ${chars.length ? chars.map((c) => `
      <div class="card char-card" data-id="${c.id}">
        <div class="avatar" data-avatar="${c.id}" style="background-color:${c.color}">${esc((c.name || '?').trim().charAt(0))}</div>
        <div class="char-info">
          <div class="char-name">${esc(c.name || 'ไม่มีชื่อ')}</div>
          <div class="char-sub" data-sub="${c.id}"></div>
        </div>
        <span style="color:var(--text-3)">›</span>
      </div>`).join('') : `
      <div class="empty-state"><div class="big">👥</div>
        <p>เก็บโปรไฟล์ตัวละคร รูปอ้างอิง<br>และบันทึกการเติบโตของตัวละครแต่ละช่วงของเรื่อง</p></div>`}
    <button class="btn btn-primary btn-block" id="btn-add-char">+ เพิ่มตัวละคร</button>`;

  // โหลด avatar รูปจริง + จำนวนช่วง แบบ async
  for (const c of chars) {
    listPhases(c.id).then(async (phases) => {
      const sub = host.querySelector(`[data-sub="${c.id}"]`);
      if (sub) sub.textContent = phases.length ? `${phases.length} ช่วงการเติบโต` : 'ยังไม่มีข้อมูลช่วง';
      const withImg = phases.find((p) => p.imageId);
      if (withImg) {
        const url = await imageUrl(withImg.imageId);
        const av = host.querySelector(`[data-avatar="${c.id}"]`);
        if (av && url) { av.style.backgroundImage = `url(${url})`; av.textContent = ''; }
      }
    });
  }

  host.querySelector('#btn-add-char').onclick = async () => {
    openModal({
      title: 'เพิ่มตัวละคร',
      render: (body, close) => {
        body.innerHTML = `
          <div class="field"><label>ชื่อตัวละคร</label><input class="input" id="c-name" placeholder="เช่น อาทิตย์"></div>
          <div class="field"><label>สีประจำตัว (ใช้ในไทม์ไลน์และผังสัมพันธ์)</label>${colorPickerHtml('#e8618c')}</div>
          <button class="btn btn-primary btn-block" id="c-save">สร้าง</button>`;
        let color = '#e8618c';
        bindColorPicker(body, (c) => { color = c; });
        body.querySelector('#c-save').onclick = async () => {
          const name = body.querySelector('#c-name').value.trim();
          if (!name) { toast('ใส่ชื่อก่อนนะ'); return; }
          const c = await createCharacter(ctx.storyId, { name, color });
          close();
          renderChars(host, ctx);
          openCharDetail(c, ctx, () => renderChars(host, ctx));
        };
      },
    });
  };

  host.querySelectorAll('.char-card').forEach((card) => {
    card.onclick = () => {
      const c = chars.find((x) => x.id === card.dataset.id);
      openCharDetail(c, ctx, () => renderChars(host, ctx));
    };
  });
}

// รายละเอียดตัวละคร + ช่วงการเติบโต
function openCharDetail(character, ctx, onDone) {
  openModal({
    title: character.name || 'ตัวละคร',
    full: true,
    onClose: onDone,
    render: async (body, close) => {
      const draw = async () => {
        const phases = await listPhases(character.id);
        body.innerHTML = `
          <div class="field"><label>ชื่อ</label><input class="input" id="c-name" value="${esc(character.name)}"></div>
          <div class="field"><label>สีประจำตัว</label>${colorPickerHtml(character.color)}</div>
          <div class="section-title" style="margin-top:16px">ช่วงการเติบโต (เวอร์ชันของตัวละคร)</div>
          <div style="font-size:12.5px;color:var(--text-3);margin-bottom:10px">
            บันทึกตัวละครแยกตามช่วงของเรื่อง เช่น "ต้นเรื่อง" → "หลังเสียพ่อ" → "ปัจจุบัน" เพื่อเห็นพัฒนาการ</div>
          ${phases.map((p, i) => `
            <div class="card phase-card" data-pid="${p.id}">
              <div class="phase-head">
                <div class="phase-img" data-pimg="${p.id}">🖼</div>
                <div style="flex:1;min-width:0">
                  <div class="phase-label">${i + 1}. ${esc(p.label || 'ไม่มีชื่อช่วง')}</div>
                  <div class="phase-desc">${esc(p.description || '')}</div>
                </div>
                <button class="icon-btn phase-menu" data-pid="${p.id}" style="width:30px;height:30px">⋯</button>
              </div>
            </div>`).join('')}
          <button class="btn btn-soft btn-block" id="p-add">+ เพิ่มช่วงการเติบโต</button>
          <button class="btn btn-ghost btn-block" id="c-del" style="margin-top:16px;color:var(--danger)">ลบตัวละคร (ลงถังขยะ)</button>`;

        for (const p of phases) {
          if (p.imageId) {
            imageUrl(p.imageId).then((url) => {
              const el = body.querySelector(`[data-pimg="${p.id}"]`);
              if (el && url) { el.style.backgroundImage = `url(${url})`; el.textContent = ''; }
            });
          }
        }

        const nameInput = body.querySelector('#c-name');
        nameInput.onchange = async () => {
          character.name = nameInput.value.trim() || character.name;
          await put('characters', character);
        };
        bindColorPicker(body, async (c) => {
          character.color = c;
          await put('characters', character);
        });

        body.querySelector('#p-add').onclick = () => editPhaseModal(null, character, ctx, draw);
        body.querySelectorAll('.phase-menu').forEach((btn) => {
          btn.onclick = async (e) => {
            e.stopPropagation();
            const p = phases.find((x) => x.id === btn.dataset.pid);
            const act = await actionSheet([
              { label: 'แก้ไขช่วงนี้', icon: '✏️' },
              { label: 'ย้ายขึ้น', icon: '⬆️' },
              { label: 'ย้ายลง', icon: '⬇️' },
              { label: 'ลบช่วงนี้', icon: '🗑️', danger: true },
            ]);
            if (!act) return;
            if (act.label === 'แก้ไขช่วงนี้') editPhaseModal(p, character, ctx, draw);
            else if (act.label === 'ย้ายขึ้น' || act.label === 'ย้ายลง') {
              const i = phases.indexOf(p);
              const j = act.label === 'ย้ายขึ้น' ? i - 1 : i + 1;
              if (j < 0 || j >= phases.length) return;
              [phases[i], phases[j]] = [phases[j], phases[i]];
              phases.forEach((x, idx) => { x.order = idx; });
              await dbBulkPut('charPhases', phases);
              draw();
            } else {
              const ok = await confirmDialog('ลบช่วงนี้? (ลบถาวร รวมรูปของช่วงนี้)', { okText: 'ลบ', danger: true });
              if (!ok) return;
              if (p.imageId) await deleteImage(p.imageId);
              await dbDelete('charPhases', p.id);
              draw();
            }
          };
        });
        body.querySelectorAll('.phase-card').forEach((card) => {
          card.onclick = (e) => {
            if (e.target.closest('.phase-menu')) return;
            const p = phases.find((x) => x.id === card.dataset.pid);
            editPhaseModal(p, character, ctx, draw);
          };
        });

        body.querySelector('#c-del').onclick = async () => {
          const ok = await confirmDialog(`ลบ "${character.name}" ?\nจะย้ายลงถังขยะ กู้คืนได้ภายใน 30 วัน`, { okText: 'ลบ', danger: true });
          if (!ok) return;
          await trashItem('characters', character);
          close();
          toast('ย้ายลงถังขยะแล้ว');
        };
      };
      await draw();
    },
  });
}

// แก้ไข/เพิ่มช่วงการเติบโต
function editPhaseModal(phase, character, ctx, onDone) {
  const isNew = !phase;
  openModal({
    title: isNew ? 'เพิ่มช่วงการเติบโต' : 'แก้ไขช่วง',
    render: (body, close) => {
      const data = phase || { label: '', description: '', imageId: null };
      body.innerHTML = `
        <div class="field"><label>ชื่อช่วง</label>
          <input class="input" id="p-label" value="${esc(data.label)}" placeholder="เช่น ต้นเรื่อง / หลัง timeskip / บทสุดท้าย"></div>
        <div class="field"><label>ลักษณะ / นิสัย / สิ่งที่เปลี่ยนไปในช่วงนี้</label>
          <textarea class="textarea" id="p-desc" rows="5" placeholder="หน้าตา การแต่งตัว นิสัย เป้าหมาย แผลใจ ความสัมพันธ์ที่เปลี่ยนไป…">${esc(data.description)}</textarea></div>
        <div class="field"><label>รูปอ้างอิงของช่วงนี้</label>
          <label class="photo-pick" id="p-photo"><span id="p-photo-label">📷 แตะเพื่อเลือกรูป</span>
            <input type="file" accept="image/*" id="p-file" hidden></label></div>
        <button class="btn btn-primary btn-block" id="p-save">บันทึก</button>`;

      const photoBox = body.querySelector('#p-photo');
      let newFile = null;
      if (data.imageId) {
        imageUrl(data.imageId).then((url) => {
          if (url) photoBox.querySelector('#p-photo-label').innerHTML = `<img src="${url}">`;
        });
      }
      body.querySelector('#p-file').onchange = (e) => {
        const f = e.target.files[0];
        if (!f) return;
        newFile = f;
        photoBox.querySelector('#p-photo-label').innerHTML = `<img src="${URL.createObjectURL(f)}">`;
      };

      body.querySelector('#p-save').onclick = async () => {
        const label = body.querySelector('#p-label').value.trim();
        const description = body.querySelector('#p-desc').value;
        let imageId = data.imageId;
        if (newFile) {
          if (imageId) await deleteImage(imageId);
          const img = await saveImage(ctx.storyId, newFile);
          imageId = img.id;
        }
        if (isNew) await createPhase(character.id, ctx.storyId, { label, description, imageId });
        else { Object.assign(phase, { label, description, imageId }); await put('charPhases', phase); }
        close();
        onDone();
      };
    },
  });
}

// ---------- สถานที่ ----------
async function renderPlaces(host, ctx) {
  const places = await listPlaces(ctx.storyId);
  host.innerHTML = `
    ${places.length ? places.map((p) => `
      <div class="card char-card" data-id="${p.id}">
        <div class="phase-img" data-img="${p.id}" style="width:50px;height:50px">🗺</div>
        <div class="char-info">
          <div class="char-name">${esc(p.name || 'ไม่มีชื่อ')}</div>
          <div class="char-sub">${esc((p.description || '').split('\n')[0])}</div>
        </div>
        <span style="color:var(--text-3)">›</span>
      </div>`).join('') : `
      <div class="empty-state"><div class="big">🗺</div>
        <p>เก็บสถานที่ในเรื่อง พร้อมรูปอ้างอิง<br>ใช้ผูกกับเหตุการณ์ในไทม์ไลน์ได้</p></div>`}
    <button class="btn btn-primary btn-block" id="btn-add-place">+ เพิ่มสถานที่</button>`;

  for (const p of places) {
    if (p.imageId) {
      imageUrl(p.imageId).then((url) => {
        const el = host.querySelector(`[data-img="${p.id}"]`);
        if (el && url) { el.style.backgroundImage = `url(${url})`; el.textContent = ''; }
      });
    }
  }

  host.querySelector('#btn-add-place').onclick = () => editPlaceModal(null, ctx, () => renderPlaces(host, ctx));
  host.querySelectorAll('.char-card').forEach((card) => {
    card.onclick = () => {
      const p = places.find((x) => x.id === card.dataset.id);
      editPlaceModal(p, ctx, () => renderPlaces(host, ctx));
    };
  });
}

function editPlaceModal(place, ctx, onDone) {
  const isNew = !place;
  openModal({
    title: isNew ? 'เพิ่มสถานที่' : 'แก้ไขสถานที่',
    render: (body, close) => {
      const data = place || { name: '', description: '', imageId: null };
      body.innerHTML = `
        <div class="field"><label>ชื่อสถานที่</label>
          <input class="input" id="pl-name" value="${esc(data.name)}" placeholder="เช่น หมู่บ้านริมผา"></div>
        <div class="field"><label>รายละเอียด</label>
          <textarea class="textarea" id="pl-desc" rows="4" placeholder="บรรยากาศ กลิ่น เสียง จุดสำคัญ กติกาของสถานที่นี้…">${esc(data.description)}</textarea></div>
        <div class="field"><label>รูปอ้างอิง</label>
          <label class="photo-pick"><span id="pl-photo-label">📷 แตะเพื่อเลือกรูป</span>
            <input type="file" accept="image/*" id="pl-file" hidden></label></div>
        <button class="btn btn-primary btn-block" id="pl-save">บันทึก</button>
        ${isNew ? '' : '<button class="btn btn-ghost btn-block" id="pl-del" style="margin-top:8px;color:var(--danger)">ลบสถานที่ (ลงถังขยะ)</button>'}`;

      let newFile = null;
      if (data.imageId) {
        imageUrl(data.imageId).then((url) => {
          if (url) body.querySelector('#pl-photo-label').innerHTML = `<img src="${url}">`;
        });
      }
      body.querySelector('#pl-file').onchange = (e) => {
        const f = e.target.files[0];
        if (!f) return;
        newFile = f;
        body.querySelector('#pl-photo-label').innerHTML = `<img src="${URL.createObjectURL(f)}">`;
      };

      body.querySelector('#pl-save').onclick = async () => {
        const name = body.querySelector('#pl-name').value.trim();
        const description = body.querySelector('#pl-desc').value;
        let imageId = data.imageId;
        if (newFile) {
          if (imageId) await deleteImage(imageId);
          const img = await saveImage(ctx.storyId, newFile);
          imageId = img.id;
        }
        if (isNew) await createPlace(ctx.storyId, { name, description, imageId });
        else { Object.assign(place, { name, description, imageId }); await put('places', place); }
        close();
        onDone();
      };

      const del = body.querySelector('#pl-del');
      if (del) del.onclick = async () => {
        const ok = await confirmDialog('ลบสถานที่นี้? กู้คืนได้จากถังขยะภายใน 30 วัน', { okText: 'ลบ', danger: true });
        if (!ok) return;
        await trashItem('places', place);
        close();
        onDone();
      };
    },
  });
}
