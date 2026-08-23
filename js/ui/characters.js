// characters.js — คลังตัวละคร (การ์ดข้อมูล + รูปโปรไฟล์/แกลเลอรี + เวอร์ชันการเติบโต), สถานที่, ข้อมูลโลก
import {
  listCharacters, createCharacter, listPhases, createPhase, listPlaces, createPlace,
  put, trashItem, saveImage, imageUrl, deleteImage, dbBulkPut, saveStory,
} from '../store.js';
import { esc, openModal, confirmDialog, toast, colorPickerHtml, bindColorPicker, actionSheet } from './components.js';
import { dbDelete } from '../db.js';
import * as worldnotes from './worldnotes.js';

let tab = 'chars';

// หัวข้อข้อมูลพื้นฐานเริ่มต้น (แก้ได้ต่อเรื่อง) + หัวข้อแนะนำตอนเพิ่มเอง
const DEFAULT_FIELDS = ['อายุ', 'บทบาท'];
const SUGGEST_FIELDS = ['พลังเวทมนตร์', 'ระดับพลัง', 'เผ่าพันธุ์', 'อาวุธ', 'จุดแข็ง', 'จุดอ่อน', 'เป้าหมาย', 'นิสัย', 'ความลับ'];

const storyFields = (ctx) => ctx.story.charFields || DEFAULT_FIELDS.slice();
// หัวข้อทั้งหมดของตัวละครหนึ่งตัว = หัวข้อของเรื่อง + หัวข้อเฉพาะตัว (ไม่ซ้ำ)
function fieldsFor(character, ctx) {
  const base = storyFields(ctx);
  const extra = (character.extraFields || []).filter((f) => !base.includes(f));
  return [...base, ...extra];
}

export async function render(main, ctx) {
  main.innerHTML = `
    <div class="seg" style="margin-bottom:14px">
      <button data-t="chars" class="${tab === 'chars' ? 'active' : ''}">👥 ตัวละคร</button>
      <button data-t="places" class="${tab === 'places' ? 'active' : ''}">🗺 สถานที่</button>
      <button data-t="world" class="${tab === 'world' ? 'active' : ''}">🌍 โลก</button>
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
  else if (tab === 'places') renderPlaces(host, ctx);
  else worldnotes.render(host, ctx);
}

// ---------- รูป: อัปโหลดพร้อมแจ้ง error ----------
async function uploadImage(ctx, file) {
  try {
    const img = await saveImage(ctx.storyId, file);
    return img.id;
  } catch (err) {
    console.error('upload image failed', err);
    toast('อัปโหลดรูปไม่สำเร็จ ลองรูปอื่นดูนะ');
    return null;
  }
}

// ---------- ตัวละคร ----------
async function renderChars(host, ctx) {
  const chars = await listCharacters(ctx.storyId);
  host.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom:8px">
      <button class="btn btn-ghost btn-sm" id="btn-fields">⚙️ หัวข้อข้อมูลตัวละคร</button>
    </div>
    ${chars.length ? chars.map((c) => `
      <div class="card char-card" data-id="${c.id}">
        <div class="avatar" data-avatar="${c.id}" style="background-color:${c.color}">${esc((c.name || '?').trim().charAt(0))}</div>
        <div class="char-info">
          <div class="char-name">${esc(c.name || 'ไม่มีชื่อ')}</div>
          <div class="char-sub" data-sub="${c.id}">${esc(infoSummary(c, ctx))}</div>
        </div>
        <span style="color:var(--text-3)">›</span>
      </div>`).join('') : `
      <div class="empty-state"><div class="big">👥</div>
        <p>เก็บโปรไฟล์ตัวละคร ข้อมูลพื้นฐาน รูปอ้างอิง<br>และบันทึกการเติบโตของตัวละครแต่ละช่วงของเรื่อง</p></div>`}
    <button class="btn btn-primary btn-block" id="btn-add-char">+ เพิ่มตัวละคร</button>`;

  // โหลด avatar (รูปโปรไฟล์ก่อน ถ้าไม่มีใช้รูปช่วงแรก)
  for (const c of chars) {
    (async () => {
      let url = c.imageId ? await imageUrl(c.imageId) : null;
      if (!url) {
        const phases = await listPhases(c.id);
        const withImg = phases.find((p) => p.imageId);
        if (withImg) url = await imageUrl(withImg.imageId);
        if (!infoSummary(c, ctx)) {
          const sub = host.querySelector(`[data-sub="${c.id}"]`);
          if (sub) sub.textContent = phases.length ? `${phases.length} ช่วงการเติบโต` : 'แตะเพื่อใส่ข้อมูล';
        }
      }
      const av = host.querySelector(`[data-avatar="${c.id}"]`);
      if (av && url) { av.style.backgroundImage = `url(${url})`; av.textContent = ''; }
    })();
  }

  host.querySelector('#btn-fields').onclick = () => manageFieldsModal(ctx, () => renderChars(host, ctx));
  host.querySelector('#btn-add-char').onclick = () => createCharModal(ctx, host);
  host.querySelectorAll('.char-card').forEach((card) => {
    card.onclick = () => {
      const c = chars.find((x) => x.id === card.dataset.id);
      openCharDetail(c, ctx, () => renderChars(host, ctx));
    };
  });
}

function infoSummary(c, ctx) {
  const vals = fieldsFor(c, ctx)
    .map((f) => (c.info || {})[f])
    .filter((v) => v && v.trim());
  return vals.slice(0, 3).join(' · ');
}

// จัดการหัวข้อข้อมูลของทั้งเรื่อง
function manageFieldsModal(ctx, onDone) {
  openModal({
    title: 'หัวข้อข้อมูลตัวละคร (ทั้งเรื่อง)',
    onClose: onDone,
    render: (body) => {
      const fields = storyFields(ctx);
      const draw = () => {
        const remain = SUGGEST_FIELDS.filter((s) => !fields.includes(s));
        body.innerHTML = `
          <p style="font-size:13px;color:var(--text-2);margin-bottom:12px">
            หัวข้อเหล่านี้จะแสดงในตัวละคร<b>ทุกตัว</b>ของเรื่องนี้ เช่น นิยายแฟนตาซีอาจมี "พลังเวทมนตร์" "ระดับพลัง"<br>
            <span style="color:var(--text-3)">ลบหัวข้อ = ซ่อนจากฟอร์ม ข้อมูลที่เคยกรอกไม่หาย</span></p>
          ${fields.length ? fields.map((f, i) => `
            <div class="field-row">
              <span style="flex:1">${esc(f)}</span>
              <button class="icon-btn" data-up="${i}" style="width:30px;height:30px" ${i === 0 ? 'disabled' : ''}>⬆️</button>
              <button class="icon-btn" data-rm="${i}" style="width:30px;height:30px;color:var(--danger)">✕</button>
            </div>`).join('') : '<div style="color:var(--text-3);text-align:center;padding:10px">ยังไม่มีหัวข้อ</div>'}
          <div style="display:flex;gap:8px;margin-top:12px">
            <input class="input" id="f-new" placeholder="เพิ่มหัวข้อใหม่ เช่น สายเวท" style="flex:1">
            <button class="btn btn-primary" id="f-add">เพิ่ม</button>
          </div>
          ${remain.length ? `<div style="font-size:12px;color:var(--text-3);margin:12px 0 6px">แตะเพื่อเพิ่มเร็ว ๆ:</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            ${remain.map((s) => `<button class="chip" data-sg="${esc(s)}">＋ ${esc(s)}</button>`).join('')}
          </div>` : ''}`;

        const save = async () => {
          ctx.story.charFields = fields;
          await saveStory(ctx.story);
        };
        body.querySelectorAll('[data-rm]').forEach((b) => {
          b.onclick = async () => { fields.splice(Number(b.dataset.rm), 1); await save(); draw(); };
        });
        body.querySelectorAll('[data-up]').forEach((b) => {
          b.onclick = async () => {
            const i = Number(b.dataset.up);
            if (i <= 0) return;
            [fields[i - 1], fields[i]] = [fields[i], fields[i - 1]];
            await save(); draw();
          };
        });
        const add = async (name) => {
          const f = (name || '').trim();
          if (!f) return;
          if (fields.includes(f)) { toast('มีหัวข้อนี้แล้ว'); return; }
          fields.push(f);
          await save(); draw();
        };
        body.querySelector('#f-add').onclick = () => add(body.querySelector('#f-new').value);
        body.querySelector('#f-new').onkeydown = (e) => { if (e.key === 'Enter') add(e.target.value); };
        body.querySelectorAll('[data-sg]').forEach((b) => { b.onclick = () => add(b.dataset.sg); });
      };
      draw();
    },
  });
}

// ฟอร์มเพิ่มหัวข้อเอง (เลือกได้: เฉพาะตัวละครนี้ หรือทุกตัวละครของเรื่อง)
function addFieldModal(ctx, character, onAdded) {
  openModal({
    title: 'เพิ่มหัวข้อข้อมูล',
    render: (body, close) => {
      body.innerHTML = `
        <div class="field"><label>ชื่อหัวข้อ</label>
          <input class="input" id="af-name" placeholder="เช่น สายเวท / สังกัด / ท่าไม้ตาย"></div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">
          ${SUGGEST_FIELDS.map((s) => `<button class="chip" data-sg="${esc(s)}">${esc(s)}</button>`).join('')}
        </div>
        <div class="field"><label>ใช้กับ</label>
          <div class="seg" id="af-scope">
            <button data-s="one" class="active">ตัวละครนี้เท่านั้น</button>
            <button data-s="all">ทุกตัวละครในเรื่อง</button>
          </div></div>
        <button class="btn btn-primary btn-block" id="af-save">เพิ่มหัวข้อ</button>`;
      let scope = 'one';
      const nameInput = body.querySelector('#af-name');
      body.querySelectorAll('[data-sg]').forEach((b) => { b.onclick = () => { nameInput.value = b.dataset.sg; }; });
      body.querySelectorAll('#af-scope button').forEach((b) => {
        b.onclick = () => {
          body.querySelectorAll('#af-scope button').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          scope = b.dataset.s;
        };
      });
      body.querySelector('#af-save').onclick = async () => {
        const f = nameInput.value.trim();
        if (!f) { toast('ใส่ชื่อหัวข้อก่อนนะ'); return; }
        if (fieldsFor(character, ctx).includes(f)) { toast('มีหัวข้อนี้แล้ว'); return; }
        if (scope === 'all') {
          const fields = storyFields(ctx);
          fields.push(f);
          ctx.story.charFields = fields;
          await saveStory(ctx.story);
        } else {
          character.extraFields = [...(character.extraFields || []), f];
          await put('characters', character);
        }
        close();
        onAdded();
      };
    },
  });
}

// สร้างตัวละคร: ชื่อ สี + ข้อมูลพื้นฐานตามหัวข้อของเรื่อง
function createCharModal(ctx, host) {
  openModal({
    title: 'เพิ่มตัวละคร',
    render: (body, close) => {
      const fields = storyFields(ctx);
      body.innerHTML = `
        <div class="field"><label>ชื่อตัวละคร</label><input class="input" id="c-name" placeholder="เช่น อาทิตย์"></div>
        <div class="field"><label>สีประจำตัว (ใช้ในไทม์ไลน์และผังสัมพันธ์)</label>${colorPickerHtml('#e8618c')}</div>
        ${fields.map((f, i) => `
          <div class="field"><label>${esc(f)}</label><input class="input" data-fi="${i}" placeholder="ใส่ทีหลังได้"></div>`).join('')}
        <div style="font-size:12px;color:var(--text-3);margin-bottom:14px">เพิ่มหัวข้ออื่น เช่น พลังเวทมนตร์ ได้ในหน้าตัวละคร หรือปุ่ม ⚙️ หัวข้อข้อมูลตัวละคร</div>
        <button class="btn btn-primary btn-block" id="c-save">สร้าง</button>`;
      let color = '#e8618c';
      bindColorPicker(body, (c) => { color = c; });
      body.querySelector('#c-save').onclick = async () => {
        const name = body.querySelector('#c-name').value.trim();
        if (!name) { toast('ใส่ชื่อก่อนนะ'); return; }
        const info = {};
        fields.forEach((f, i) => {
          const v = body.querySelector(`[data-fi="${i}"]`).value.trim();
          if (v) info[f] = v;
        });
        const c = await createCharacter(ctx.storyId, { name, color, info, extraFields: [], galleryIds: [], imageId: null });
        close();
        renderChars(host, ctx);
        openCharDetail(c, ctx, () => renderChars(host, ctx));
      };
    },
  });
}

// รายละเอียดตัวละคร: โปรไฟล์ + การ์ดข้อมูล + แกลเลอรี + ช่วงการเติบโต
function openCharDetail(character, ctx, onDone) {
  openModal({
    title: character.name || 'ตัวละคร',
    full: true,
    onClose: onDone,
    render: async (body, close) => {
      const draw = async () => {
        const phases = await listPhases(character.id);
        const fields = fieldsFor(character, ctx);
        const gallery = character.galleryIds || [];
        body.innerHTML = `
          <div style="display:flex;flex-direction:column;align-items:center;margin-bottom:14px">
            <label class="avatar lg" id="c-avatar" style="background-color:${character.color};cursor:pointer">
              <span id="c-avatar-init">${esc((character.name || '?').trim().charAt(0))}</span>
              <input type="file" accept="image/*" id="c-profile-file" class="file-hidden">
            </label>
            <div style="font-size:12px;color:var(--text-3);margin-top:6px">แตะรูปเพื่อเปลี่ยนรูปโปรไฟล์</div>
          </div>
          <div class="field"><label>ชื่อ</label><input class="input" id="c-name" value="${esc(character.name)}"></div>
          <div class="field"><label>สีประจำตัว</label>${colorPickerHtml(character.color)}</div>

          <div class="section-title" style="margin-top:16px">ข้อมูลตัวละคร</div>
          <div class="card" style="padding:6px 14px">
            ${fields.length ? fields.map((f) => `
              <div class="cf-row">
                <label>${esc(f)}</label>
                <input class="cf-input" data-cf="${esc(f)}" value="${esc((character.info || {})[f] || '')}" placeholder="—">
                ${(character.extraFields || []).includes(f) ? `<button class="icon-btn" data-cf-rm="${esc(f)}" style="width:28px;height:28px;color:var(--text-3)">✕</button>` : ''}
              </div>`).join('') : '<div style="color:var(--text-3);font-size:13px;padding:8px 0">ยังไม่มีหัวข้อข้อมูล</div>'}
          </div>
          <button class="btn btn-soft btn-block btn-sm" id="c-add-field" style="margin-top:8px">＋ เพิ่มหัวข้อข้อมูล</button>

          <div class="section-title" style="margin-top:18px">รูปอื่น ๆ</div>
          <div class="gallery-grid">
            ${gallery.map((gid) => `<div class="g-thumb" data-g="${gid}"></div>`).join('')}
            <label class="g-thumb g-add">＋<input type="file" accept="image/*" multiple id="c-gallery-file" class="file-hidden"></label>
          </div>

          <div class="section-title" style="margin-top:18px">ช่วงการเติบโต (เวอร์ชันของตัวละคร)</div>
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

        // โปรไฟล์
        if (character.imageId) {
          imageUrl(character.imageId).then((url) => {
            const av = body.querySelector('#c-avatar');
            if (av && url) {
              av.style.backgroundImage = `url(${url})`;
              const init = av.querySelector('#c-avatar-init');
              if (init) init.textContent = '';
            }
          });
        }
        body.querySelector('#c-profile-file').onchange = async (e) => {
          const f = e.target.files[0];
          if (!f) return;
          const newId = await uploadImage(ctx, f);
          if (!newId) return;
          if (character.imageId) await deleteImage(character.imageId);
          character.imageId = newId;
          await put('characters', character);
          toast('เปลี่ยนรูปโปรไฟล์แล้ว');
          draw();
        };

        // แกลเลอรี
        for (const gid of gallery) {
          imageUrl(gid).then((url) => {
            const el = body.querySelector(`[data-g="${gid}"]`);
            if (el && url) el.style.backgroundImage = `url(${url})`;
          });
        }
        body.querySelector('#c-gallery-file').onchange = async (e) => {
          const files = [...e.target.files];
          if (!files.length) return;
          let added = 0;
          for (const f of files) {
            const id = await uploadImage(ctx, f);
            if (id) { character.galleryIds = [...(character.galleryIds || []), id]; added++; }
          }
          if (added) {
            await put('characters', character);
            toast(`เพิ่มรูปแล้ว ${added} รูป`);
            draw();
          }
        };
        body.querySelectorAll('.g-thumb[data-g]').forEach((el) => {
          el.onclick = async () => {
            const gid = el.dataset.g;
            const act = await actionSheet([
              { label: 'ดูรูปเต็ม', icon: '🔍' },
              { label: 'ตั้งเป็นรูปโปรไฟล์', icon: '⭐' },
              { label: 'ลบรูปนี้', icon: '🗑️', danger: true },
            ]);
            if (!act) return;
            if (act.label === 'ดูรูปเต็ม') {
              const url = await imageUrl(gid);
              if (url) openModal({ title: character.name, render: (b) => { b.innerHTML = `<img src="${url}" style="width:100%;border-radius:12px">`; } });
            } else if (act.label === 'ตั้งเป็นรูปโปรไฟล์') {
              character.galleryIds = (character.galleryIds || []).filter((x) => x !== gid);
              if (character.imageId) character.galleryIds.push(character.imageId);
              character.imageId = gid;
              await put('characters', character);
              draw();
            } else {
              const ok = await confirmDialog('ลบรูปนี้ถาวร?', { okText: 'ลบ', danger: true });
              if (!ok) return;
              character.galleryIds = (character.galleryIds || []).filter((x) => x !== gid);
              await put('characters', character);
              await deleteImage(gid);
              draw();
            }
          };
        });

        // ชื่อ + สี
        const nameInput = body.querySelector('#c-name');
        nameInput.onchange = async () => {
          character.name = nameInput.value.trim() || character.name;
          await put('characters', character);
        };
        bindColorPicker(body, async (c) => {
          character.color = c;
          await put('characters', character);
        });

        // ข้อมูลตัวละคร
        body.querySelectorAll('.cf-input').forEach((inp) => {
          inp.onchange = async () => {
            character.info = character.info || {};
            const v = inp.value.trim();
            if (v) character.info[inp.dataset.cf] = v;
            else delete character.info[inp.dataset.cf];
            await put('characters', character);
          };
        });
        body.querySelectorAll('[data-cf-rm]').forEach((b) => {
          b.onclick = async () => {
            const f = b.dataset.cfRm;
            const ok = await confirmDialog(`เอาหัวข้อ "${f}" ออกจากตัวละครนี้?`, { okText: 'เอาออก', danger: true });
            if (!ok) return;
            character.extraFields = (character.extraFields || []).filter((x) => x !== f);
            if (character.info) delete character.info[f];
            await put('characters', character);
            draw();
          };
        });
        body.querySelector('#c-add-field').onclick = () => addFieldModal(ctx, character, draw);

        // ช่วงการเติบโต
        for (const p of phases) {
          if (p.imageId) {
            imageUrl(p.imageId).then((url) => {
              const el = body.querySelector(`[data-pimg="${p.id}"]`);
              if (el && url) { el.style.backgroundImage = `url(${url})`; el.textContent = ''; }
            });
          }
        }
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
            <input type="file" accept="image/*" id="p-file" class="file-hidden"></label></div>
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
          const newId = await uploadImage(ctx, newFile);
          if (newId) {
            if (imageId) await deleteImage(imageId);
            imageId = newId;
          }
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
            <input type="file" accept="image/*" id="pl-file" class="file-hidden"></label></div>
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
          const newId = await uploadImage(ctx, newFile);
          if (newId) {
            if (imageId) await deleteImage(imageId);
            imageId = newId;
          }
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
