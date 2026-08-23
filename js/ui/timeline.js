// timeline.js — Timeline เหตุการณ์ (เรียงตามผังโครงสร้างหรือจัดเอง) + สลับไปมุมมองโครงสร้างนิยาย
import {
  listEvents, createEvent, put, trashItem, listPlaces, listCharacters, listChapters,
  listEventLinks, dbBulkPut, getSettings, saveSettings, saveStory, uid, get,
} from '../store.js';
import {
  esc, openModal, confirmDialog, toast, PALETTE, colorPickerHtml, bindColorPicker,
} from './components.js';
import { orderEvents } from '../ordering.js';
import * as eventmap from './eventmap.js';

let trackFilter = 'all';

export async function render(host, ctx) {
  const settings = await getSettings();
  const mode = settings.timelineMode || 'list';
  host.innerHTML = `
    <div class="seg" style="margin-bottom:8px">
      <button data-m="list" class="${mode === 'list' ? 'active' : ''}">⏱ Timeline</button>
      <button data-m="map" class="${mode === 'map' ? 'active' : ''}">🕸 โครงสร้างนิยาย</button>
    </div>
    <div style="display:flex;margin-bottom:10px">
      <button class="btn btn-ghost btn-sm" id="btn-tracks">🎨 สายเรื่อง</button>
    </div>
    <div id="tl-host"></div>`;

  host.querySelectorAll('[data-m]').forEach((b) => {
    b.onclick = async () => {
      await saveSettings({ timelineMode: b.dataset.m });
      render(host, ctx);
    };
  });
  host.querySelector('#btn-tracks').onclick = () => manageTracksModal(ctx, () => render(host, ctx));

  const inner = host.querySelector('#tl-host');
  if (mode === 'map') eventmap.render(inner, ctx);
  else renderList(inner, ctx);
}

// ---------- มุมมอง Timeline ----------
async function renderList(host, ctx) {
  const [events, places, chars, chapters, links, layout, settings] = await Promise.all([
    listEvents(ctx.storyId), listPlaces(ctx.storyId), listCharacters(ctx.storyId),
    listChapters(ctx.storyId), listEventLinks(ctx.storyId), get('eventLayout', ctx.storyId), getSettings(),
  ]);
  const sortMode = settings.timelineSort || 'structure';
  const tracks = ctx.story.tracks || [];
  const placeOf = (id) => places.find((p) => p.id === id);
  const charOf = (id) => chars.find((c) => c.id === id);
  const chapterOf = (id) => chapters.find((c) => c.id === id);
  const trackOf = (id) => tracks.find((t) => t.id === id);
  if (trackFilter !== 'all' && !trackOf(trackFilter)) trackFilter = 'all';

  const keep = (ev) => trackFilter === 'all' || ev.trackId === trackFilter;
  // เรียงตามผังโครงสร้าง: ไล่ตามลูกศร แล้วดูตำแหน่งกล่อง / หรือใช้ลำดับที่จัดเอง
  const groups = sortMode === 'structure'
    ? orderEvents(events, links, (layout && layout.positions) || {}).groups
        .map((g) => ({ ...g, events: g.events.filter(keep) })).filter((g) => g.events.length)
    : events.filter(keep).map((ev) => ({ events: [ev] }));
  const shown = groups.reduce((n, g) => n + g.events.length, 0);

  const card = (ev) => {
    const tr = trackOf(ev.trackId);
    const ch = chapterOf(ev.chapterId);
    const color = ev.color || (tr && tr.color) || 'var(--accent)';
    return `
    <div class="card tl-item" data-id="${ev.id}" style="--tl-dot:${color}">
      ${ev.timeLabel ? `<div class="tl-time">⏱ ${esc(ev.timeLabel)}</div>` : ''}
      <div class="tl-title">${esc(ev.title || 'ไม่มีชื่อเหตุการณ์')}</div>
      ${ev.description ? `<div class="tl-desc">${esc(ev.description)}</div>` : ''}
      <div class="tl-chips">
        ${tr ? `<span class="mini-chip" style="color:${tr.color};font-weight:700"><span class="dot" style="background:${tr.color}"></span>${esc(tr.name)}</span>` : ''}
        ${ch ? `<span class="mini-chip">📄 ${esc(ch.title)}</span>` : ''}
        ${placeOf(ev.placeId) ? `<span class="mini-chip">📍 ${esc(placeOf(ev.placeId).name)}</span>` : ''}
        ${(ev.characterIds || []).map((cid) => {
          const c = charOf(cid);
          return c ? `<span class="mini-chip"><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</span>` : '';
        }).join('')}
      </div>
    </div>`;
  };

  host.innerHTML = `
    <div class="seg seg-sm" style="margin-bottom:10px">
      <button data-s="structure" class="${sortMode === 'structure' ? 'active' : ''}">🔗 เรียงตามผัง</button>
      <button data-s="manual" class="${sortMode === 'manual' ? 'active' : ''}">✋ ลำดับที่จัดเอง</button>
    </div>
    ${sortMode === 'structure' ? `<div class="tl-hint">ไล่ตามหัวลูกศรในโครงสร้างนิยาย · ที่ไม่มีลูกศรเรียงตามตำแหน่งกล่อง (บนมาก่อน)</div>` : ''}
    ${tracks.length ? `<div class="filter-row">
      <button class="chip ${trackFilter === 'all' ? 'active' : ''}" data-tf="all">ทุกสาย</button>
      ${tracks.map((t) => `
        <button class="chip ${trackFilter === t.id ? 'active' : ''}" data-tf="${t.id}">
          <span class="dot" style="background:${t.color};display:inline-block;width:8px;height:8px;border-radius:50%"></span> ${esc(t.name)}
        </button>`).join('')}
    </div>` : ''}
    ${shown ? `<div class="tl-wrap">
      ${groups.map((g) => g.events.length > 1
        ? `<div class="tl-parallel">
             <div class="tl-par-label">⇄ เกิดขึ้นพร้อมกัน / ขนานกัน</div>
             ${g.events.map(card).join('')}
           </div>`
        : card(g.events[0])).join('')}
    </div>` : `
    <div class="empty-state"><div class="big">⏱</div>
      <p>วางลำดับเหตุการณ์ของเรื่อง<br>อะไรเกิดขึ้น · เมื่อไร · ที่ไหน · ใครอยู่ในเหตุการณ์<br>
      <span style="font-size:12.5px">มีเหตุการณ์คู่ขนานหลายเส้นเรื่อง? ใช้ปุ่ม 🎨 สายเรื่อง<br>อยากเห็นเป็นผัง? สลับไป 🕸 โครงสร้างนิยาย</span></p></div>`}
    <button class="btn btn-primary btn-block" id="btn-add-ev">+ เพิ่มเหตุการณ์</button>`;

  host.querySelectorAll('[data-s]').forEach((b) => {
    b.onclick = async () => { await saveSettings({ timelineSort: b.dataset.s }); renderList(host, ctx); };
  });
  host.querySelectorAll('[data-tf]').forEach((chip) => {
    chip.onclick = () => { trackFilter = chip.dataset.tf; renderList(host, ctx); };
  });
  host.querySelector('#btn-add-ev').onclick =
    () => editEventModal(null, events, places, chars, ctx, () => renderList(host, ctx), chapters, sortMode);
  host.querySelectorAll('.tl-item').forEach((el) => {
    el.onclick = () => {
      const ev = events.find((e) => e.id === el.dataset.id);
      editEventModal(ev, events, places, chars, ctx, () => renderList(host, ctx), chapters, sortMode);
    };
  });
}

// ---------- จัดการสายเรื่อง ----------
function manageTracksModal(ctx, onDone) {
  openModal({
    title: 'สายเรื่อง (เหตุการณ์คู่ขนาน)',
    onClose: onDone,
    render: (body) => {
      const draw = () => {
        const tracks = ctx.story.tracks || [];
        body.innerHTML = `
          <p style="font-size:13px;color:var(--text-2);margin-bottom:12px">
            แบ่งเหตุการณ์เป็นหลายเส้นเรื่องที่เดินคู่ขนานกัน เช่น "ฝั่งพระเอก" "ฝั่งตัวร้าย" "เหตุการณ์ในอดีต"<br>
            แล้วกรองดูทีละสาย หรือดูรวมกันบน Timeline เดียวได้</p>
          ${tracks.length ? tracks.map((t) => `
            <div class="field-row" data-tid="${t.id}" style="cursor:pointer">
              <span class="dot" style="background:${t.color};width:14px;height:14px;border-radius:50%;flex:none"></span>
              <span style="flex:1">${esc(t.name)}</span>
              <span style="color:var(--text-3)">แตะเพื่อแก้ ›</span>
            </div>`).join('') : '<div style="color:var(--text-3);text-align:center;padding:10px">ยังไม่มีสายเรื่อง</div>'}
          <div style="display:flex;gap:8px;margin-top:12px">
            <input class="input" id="t-new" placeholder="เพิ่มสายเรื่อง เช่น ฝั่งตัวร้าย" style="flex:1">
            <button class="btn btn-primary" id="t-add">เพิ่ม</button>
          </div>`;

        const add = async (name) => {
          const n = (name || '').trim();
          if (!n) return;
          const list = ctx.story.tracks || [];
          list.push({ id: uid(), name: n, color: PALETTE[list.length % PALETTE.length] });
          ctx.story.tracks = list;
          await saveStory(ctx.story);
          draw();
        };
        body.querySelector('#t-add').onclick = () => add(body.querySelector('#t-new').value);
        body.querySelector('#t-new').onkeydown = (e) => { if (e.key === 'Enter') add(e.target.value); };
        body.querySelectorAll('[data-tid]').forEach((row) => {
          row.onclick = () => {
            const t = (ctx.story.tracks || []).find((x) => x.id === row.dataset.tid);
            editTrackModal(t, ctx, draw);
          };
        });
      };
      draw();
    },
  });
}

function editTrackModal(track, ctx, onDone) {
  openModal({
    title: 'แก้ไขสายเรื่อง',
    render: (body, close) => {
      body.innerHTML = `
        <div class="field"><label>ชื่อสาย</label><input class="input" id="t-name" value="${esc(track.name)}"></div>
        <div class="field"><label>สี</label>${colorPickerHtml(track.color)}</div>
        <button class="btn btn-primary btn-block" id="t-save">บันทึก</button>
        <button class="btn btn-ghost btn-block" id="t-del" style="margin-top:8px;color:var(--danger)">ลบสายนี้ (เหตุการณ์ไม่หาย แค่ไม่มีสาย)</button>`;
      let color = track.color;
      bindColorPicker(body, (c) => { color = c; });
      body.querySelector('#t-save').onclick = async () => {
        track.name = body.querySelector('#t-name').value.trim() || track.name;
        track.color = color;
        await saveStory(ctx.story);
        close();
        onDone();
      };
      body.querySelector('#t-del').onclick = async () => {
        const ok = await confirmDialog(`ลบสาย "${track.name}"? เหตุการณ์ในสายจะยังอยู่ครบ`, { okText: 'ลบ', danger: true });
        if (!ok) return;
        ctx.story.tracks = (ctx.story.tracks || []).filter((t) => t.id !== track.id);
        await saveStory(ctx.story);
        close();
        onDone();
      };
    },
  });
}

// ---------- แก้ไข/เพิ่มเหตุการณ์ (ใช้ร่วมกับหน้าโครงสร้างนิยาย) ----------
// onDone(created) — created = เหตุการณ์ใหม่ที่เพิ่งสร้าง (ถ้าเป็นการแก้ไขจะเป็น null)
export function editEventModal(ev, events, places, chars, ctx, onDone, chapters = [], sortMode = 'structure') {
  const isNew = !ev;
  const tracks = ctx.story.tracks || [];
  openModal({
    title: isNew ? 'เพิ่มเหตุการณ์' : 'แก้ไขเหตุการณ์',
    render: (body, close) => {
      const data = ev || { title: '', description: '', timeLabel: '', placeId: null, characterIds: [], trackId: null, chapterId: null, color: null };
      body.innerHTML = `
        <div class="field"><label>เหตุการณ์</label>
          <input class="input" id="e-title" value="${esc(data.title)}" placeholder="เช่น พระเอกพบนางเอกครั้งแรก"></div>
        <div class="field"><label>เมื่อไร (เขียนอิสระ)</label>
          <input class="input" id="e-time" value="${esc(data.timeLabel)}" placeholder="เช่น ปี 1 ฤดูหนาว / ตอนที่ 3 / วัยเด็ก"></div>
        ${tracks.length ? `<div class="field"><label>สายเรื่อง</label>
          <select class="select" id="e-track">
            <option value="">— ไม่ระบุ —</option>
            ${tracks.map((t) => `<option value="${t.id}" ${t.id === data.trackId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select></div>` : ''}
        <div class="field"><label>รายละเอียด</label>
          <textarea class="textarea" id="e-desc" rows="4">${esc(data.description)}</textarea></div>
        <div class="field"><label>ที่ไหน</label>
          <select class="select" id="e-place">
            <option value="">— ไม่ระบุ —</option>
            ${places.map((p) => `<option value="${p.id}" ${p.id === data.placeId ? 'selected' : ''}>${esc(p.name || 'ไม่มีชื่อ')}</option>`).join('')}
          </select>
          ${places.length ? '' : '<div style="font-size:12px;color:var(--text-3);margin-top:4px">เพิ่มสถานที่ได้ที่แท็บ โลก › สถานที่</div>'}</div>
        <div class="field"><label>ตอนที่เกี่ยวข้อง (ไม่ใส่ก็ได้ ถ้าเป็นพล็อตภาพรวม)</label>
          <select class="select" id="e-chapter">
            <option value="">— ไม่ผูกกับตอนไหน —</option>
            ${chapters.map((c) => `<option value="${c.id}" ${c.id === data.chapterId ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}
          </select></div>
        <div class="field"><label>ใครเกี่ยวข้อง (จะขึ้นบนการ์ดในผังโครงสร้างด้วย)</label>
          <div id="e-chars" style="display:flex;flex-wrap:wrap;gap:7px">
            ${chars.length ? chars.map((c) => `
              <button type="button" class="chip ${data.characterIds?.includes(c.id) ? 'active' : ''}" data-cid="${c.id}">
                <span style="color:${c.color}">●</span> ${esc(c.name || 'ไม่มีชื่อ')}
              </button>`).join('') : '<div style="font-size:12px;color:var(--text-3)">ยังไม่มีตัวละคร — เพิ่มได้ที่แท็บ โลก</div>'}
          </div></div>
        <div class="field"><label>สีกล่อง (ไม่เลือก = ใช้สีของสายเรื่อง)</label>
          ${colorPickerHtml(data.color)}
          <button class="btn btn-ghost btn-sm" id="e-color-clear" style="margin-top:8px">ใช้สีสายเรื่อง</button></div>
        <button class="btn btn-primary btn-block" id="e-save">บันทึก</button>
        ${isNew ? '' : (sortMode === 'manual' ? `
          <div style="display:flex;gap:8px;margin-top:8px">
            <button class="btn btn-ghost btn-sm" id="e-up" style="flex:1">⬆️ ย้ายขึ้น</button>
            <button class="btn btn-ghost btn-sm" id="e-down" style="flex:1">⬇️ ย้ายลง</button>
          </div>` : `
          <div style="font-size:12px;color:var(--text-3);margin-top:10px;text-align:center">
            ตอนนี้ Timeline เรียงตามผังโครงสร้าง — ย้ายลำดับได้โดยลากกล่องในหน้า 🕸 โครงสร้างนิยาย</div>`) +
        `<button class="btn btn-ghost btn-block" id="e-del" style="margin-top:8px;color:var(--danger)">ลบเหตุการณ์</button>`}`;

      const selectedChars = new Set(data.characterIds || []);
      body.querySelectorAll('#e-chars .chip').forEach((chip) => {
        chip.onclick = () => {
          const id = chip.dataset.cid;
          if (selectedChars.has(id)) selectedChars.delete(id);
          else selectedChars.add(id);
          chip.classList.toggle('active');
        };
      });

      let color = data.color || null;
      bindColorPicker(body, (c) => { color = c; });
      body.querySelector('#e-color-clear').onclick = () => {
        color = null;
        body.querySelectorAll('.color-dot').forEach((d) => d.classList.remove('sel'));
        toast('จะใช้สีของสายเรื่อง');
      };

      body.querySelector('#e-save').onclick = async () => {
        const trackSel = body.querySelector('#e-track');
        const patch = {
          title: body.querySelector('#e-title').value.trim(),
          timeLabel: body.querySelector('#e-time').value.trim(),
          description: body.querySelector('#e-desc').value,
          placeId: body.querySelector('#e-place').value || null,
          chapterId: body.querySelector('#e-chapter').value || null,
          trackId: trackSel ? (trackSel.value || null) : (data.trackId || null),
          characterIds: [...selectedChars],
          color,
        };
        let created = null;
        if (isNew) created = await createEvent(ctx.storyId, patch);
        else { Object.assign(ev, patch); await put('events', ev); }
        close();
        onDone(created);
      };

      if (!isNew) {
        const up = body.querySelector('#e-up');
        if (up) {
          const move = async (dir) => {
            const i = events.indexOf(ev);
            const j = i + dir;
            if (j < 0 || j >= events.length) return;
            [events[i], events[j]] = [events[j], events[i]];
            events.forEach((e, idx) => { e.order = idx; });
            await dbBulkPut('events', events);
            close();
            onDone(null);
          };
          up.onclick = () => move(-1);
          body.querySelector('#e-down').onclick = () => move(1);
        }
        body.querySelector('#e-del').onclick = async () => {
          const ok = await confirmDialog('ลบเหตุการณ์นี้? กู้คืนได้จากถังขยะภายใน 30 วัน', { okText: 'ลบ', danger: true });
          if (!ok) return;
          await trashItem('events', ev);
          close();
          toast('ลบแล้ว');
          onDone(null);
        };
      }
    },
  });
}
