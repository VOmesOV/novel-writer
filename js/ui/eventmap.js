// eventmap.js — โครงสร้างนิยาย: การ์ดเหตุการณ์ลากจัดอิสระ (คู่ขนาน/แตกแขนง/วนกลับ) + เส้นเชื่อมมีหัวลูกศร
import {
  listEvents, listEventLinks, createEventLink, put, get,
  listPlaces, listCharacters, listChapters,
} from '../store.js';
import {
  esc, openModal, confirmDialog, toast, debounce, PALETTE,
  colorPickerHtml, bindColorPicker, bindPanZoom, clampZoom,
} from './components.js';
import { dbPut, dbDelete } from '../db.js';
import { editEventModal } from './timeline.js';

const W = 154;         // ความกว้างการ์ด
const NS = 'http://www.w3.org/2000/svg';

// ตัดข้อความแบบนับเป็นตัวอักษรจริง (กันอิโมจิขาดครึ่ง)
const cut = (s, n) => {
  const ch = [...String(s || '').trim()];
  return ch.length > n ? ch.slice(0, n).join('') + '…' : ch.join('');
};

// ตำแหน่งเริ่มต้นถ้ายังไม่เคยจัดผัง: เรียงสลับซ้าย-ขวาไล่ลงมา
const defaultPos = (i) => ({ x: 120 + (i % 2) * 190, y: 70 + i * 100 });

export async function render(host, ctx) {
  const [events, links, layout, places, chars, chapters] = await Promise.all([
    listEvents(ctx.storyId), listEventLinks(ctx.storyId), get('eventLayout', ctx.storyId),
    listPlaces(ctx.storyId), listCharacters(ctx.storyId), listChapters(ctx.storyId),
  ]);
  const tracks = ctx.story.tracks || [];
  const trackOf = (id) => tracks.find((t) => t.id === id);
  const charOf = (id) => chars.find((c) => c.id === id);
  const chapterOf = (id) => chapters.find((c) => c.id === id);
  const rerender = () => render(host, ctx);

  const addBtn = `<button class="btn btn-primary btn-block" id="btn-add-ev" style="margin-top:4px">+ เพิ่มเหตุการณ์</button>`;

  if (!events.length) {
    host.innerHTML = `<div class="empty-state"><div class="big">🕸</div>
      <p>วางโครงสร้างนิยายแบบเห็นภาพ<br>ลากการ์ดวางตรงไหนก็ได้ — คู่ขนาน แตกแขนง วนกลับ ไม่ต้องเป็นเส้นตรง<br>
      <span style="font-size:12.5px">เชื่อมลูกศรแล้ว Timeline จะเรียงลำดับให้อัตโนมัติ</span></p></div>${addBtn}`;
    host.querySelector('#btn-add-ev').onclick = () => addEvent();
    return;
  }

  const positions = (layout && layout.positions) || {};
  let missing = false;
  events.forEach((ev, i) => {
    if (!positions[ev.id]) { positions[ev.id] = defaultPos(i); missing = true; }
  });
  if (missing) dbPut('eventLayout', { storyId: ctx.storyId, positions });

  host.innerHTML = `
    <div class="graph-wrap" id="ewrap">
      <svg id="esvg"><g id="eworld"><g id="eedges"></g><g id="enodes"></g></g></svg>
      <div class="graph-zoom">
        <button id="ez-in">+</button>
        <button id="ez-out">−</button>
        <button id="ez-fit" style="font-size:14px">⤢</button>
      </div>
    </div>
    <div style="font-size:12px;color:var(--text-3);margin:8px 2px">
      ลากการ์ดเพื่อจัดผัง · ใช้สองนิ้วย่อ-ขยาย · แตะการ์ดเพื่อแก้ไข · แตะป้ายเส้นเพื่อแก้ลูกศร</div>
    <div style="display:flex;gap:8px;margin-top:4px">
      <button class="btn btn-soft" id="btn-add-link" style="flex:1">🔗 เชื่อมลูกศร</button>
      <button class="btn btn-primary" id="btn-add-ev" style="flex:1">+ เพิ่มเหตุการณ์</button>
    </div>`;

  const svg = host.querySelector('#esvg');
  const world = host.querySelector('#eworld');
  const edgesG = host.querySelector('#eedges');
  const nodesG = host.querySelector('#enodes');

  // ---------- ขนาดการ์ด (สูงตามเนื้อหา) ----------
  const cardInfo = new Map();
  for (const ev of events) {
    const tr = trackOf(ev.trackId);
    const ch = chapterOf(ev.chapterId);
    const sub = [ev.timeLabel, tr && tr.name, ch && `📄 ${cut(ch.title, 9)}`].filter(Boolean).join(' · ');
    const evChars = (ev.characterIds || []).map(charOf).filter(Boolean);
    const h = 34 + (sub ? 13 : 0) + (evChars.length ? 17 : 0);
    cardInfo.set(ev.id, { sub, chars: evChars, h, color: ev.color || (tr && tr.color) || '#6d5ce7' });
  }

  // ต้องแก้ค่าในอ็อบเจกต์เดิมเสมอ (bindPanZoom ถืออ้างอิงตัวนี้ไว้) ห้ามสร้างตัวใหม่ทับ
  const view = { x: 20, y: 20, s: 1 };
  const applyView = () => world.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.s})`);
  const fit = () => {
    const xs = events.map((e) => positions[e.id].x), ys = events.map((e) => positions[e.id].y);
    const minX = Math.min(...xs) - W, maxX = Math.max(...xs) + W;
    const minY = Math.min(...ys) - 70, maxY = Math.max(...ys) + 70;
    const w = svg.clientWidth || 360, h = svg.clientHeight || 400;
    const s = clampZoom(Math.min(1.3, w / (maxX - minX), h / (maxY - minY)));
    Object.assign(view, { s, x: (w - (maxX + minX) * s) / 2, y: (h - (maxY + minY) * s) / 2 });
    applyView();
  };

  const saveLayout = debounce(() => {
    dbPut('eventLayout', { storyId: ctx.storyId, positions });
  }, 800);

  // ---------- เส้นเชื่อม + หัวลูกศร ----------
  // หาจุดที่เส้นตัดขอบกล่อง เพื่อให้หัวลูกศรจ่อขอบการ์ดพอดี
  function edgePoint(from, to, hw, hh) {
    const dx = to.x - from.x, dy = to.y - from.y;
    if (!dx && !dy) return to;
    const k = Math.min(Math.abs(dx) > 0.01 ? hw / Math.abs(dx) : Infinity,
                       Math.abs(dy) > 0.01 ? hh / Math.abs(dy) : Infinity);
    return { x: to.x - dx * k, y: to.y - dy * k };
  }

  function drawEdges() {
    edgesG.innerHTML = '';
    const defs = document.createElementNS(NS, 'defs');
    edgesG.appendChild(defs);
    for (const link of links) {
      const a = positions[link.fromId], b = positions[link.toId];
      const ia = cardInfo.get(link.fromId), ib = cardInfo.get(link.toId);
      if (!a || !b || !ia || !ib) continue;
      const color = link.color || '#9aa0a6';
      const p1 = edgePoint(b, a, W / 2, ia.h / 2);
      const p2 = edgePoint(a, b, W / 2, ib.h / 2);

      const marker = document.createElementNS(NS, 'marker');
      marker.setAttribute('id', `arw-${link.id}`);
      marker.setAttribute('viewBox', '0 0 10 10');
      marker.setAttribute('refX', '9'); marker.setAttribute('refY', '5');
      marker.setAttribute('markerWidth', '5'); marker.setAttribute('markerHeight', '5');
      marker.setAttribute('orient', 'auto-start-reverse');
      const head = document.createElementNS(NS, 'path');
      head.setAttribute('d', 'M 0 0 L 10 5 L 0 10 z');
      head.setAttribute('fill', color);
      marker.appendChild(head);
      defs.appendChild(marker);

      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', p1.x); line.setAttribute('y1', p1.y);
      line.setAttribute('x2', p2.x); line.setAttribute('y2', p2.y);
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', '2.2');
      line.setAttribute('stroke-linecap', 'round');
      if (link.dashed) line.setAttribute('stroke-dasharray', '8 6');
      line.setAttribute('marker-end', `url(#arw-${link.id})`);
      edgesG.appendChild(line);

      const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      const hit = document.createElementNS(NS, 'circle');
      hit.setAttribute('cx', mx); hit.setAttribute('cy', my);
      hit.setAttribute('r', '17'); hit.setAttribute('fill', 'transparent');
      hit.style.cursor = 'pointer';
      hit.addEventListener('click', (e) => { e.stopPropagation(); editLinkModal(link, events, rerender); });
      edgesG.appendChild(hit);

      const label = document.createElementNS(NS, 'text');
      label.setAttribute('x', mx); label.setAttribute('y', my - 5);
      label.setAttribute('class', 'graph-edge-label');
      label.textContent = link.label || '•';
      label.style.cursor = 'pointer';
      label.addEventListener('click', (e) => { e.stopPropagation(); editLinkModal(link, events, rerender); });
      edgesG.appendChild(label);
    }
  }

  // ---------- การ์ดเหตุการณ์ ----------
  function drawNodes() {
    nodesG.innerHTML = '';
    for (const ev of events) {
      const p = positions[ev.id];
      const info = cardInfo.get(ev.id);
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('transform', `translate(${p.x},${p.y})`);
      g.style.cursor = 'grab';

      const top = -info.h / 2;
      const rect = document.createElementNS(NS, 'rect');
      rect.setAttribute('x', -W / 2); rect.setAttribute('y', top);
      rect.setAttribute('width', W); rect.setAttribute('height', info.h);
      rect.setAttribute('rx', 11);
      rect.setAttribute('class', 'emap-card');
      rect.setAttribute('stroke', info.color);
      g.appendChild(rect);

      const tint = document.createElementNS(NS, 'rect');
      tint.setAttribute('x', -W / 2); tint.setAttribute('y', top);
      tint.setAttribute('width', W); tint.setAttribute('height', info.h);
      tint.setAttribute('rx', 11);
      tint.setAttribute('fill', info.color);
      tint.setAttribute('opacity', '0.1');
      g.appendChild(tint);

      let y = top + 19;
      const title = document.createElementNS(NS, 'text');
      title.setAttribute('y', y);
      title.setAttribute('class', 'emap-title');
      title.textContent = cut(ev.title || 'ไม่มีชื่อ', 13);
      g.appendChild(title);

      if (info.sub) {
        y += 13;
        const sub = document.createElementNS(NS, 'text');
        sub.setAttribute('y', y);
        sub.setAttribute('class', 'emap-sub');
        sub.textContent = cut(info.sub, 24);
        g.appendChild(sub);
      }

      // ตัวละครที่เกี่ยวข้อง: วงกลมสีประจำตัว + อักษรแรก
      if (info.chars.length) {
        y += 16;
        const show = info.chars.slice(0, 5);
        const extra = info.chars.length - show.length;
        const step = 16;
        const total = show.length * step + (extra ? 18 : 0);
        let cx = -total / 2 + step / 2;
        for (const c of show) {
          const dot = document.createElementNS(NS, 'circle');
          dot.setAttribute('cx', cx); dot.setAttribute('cy', y - 4);
          dot.setAttribute('r', '7');
          dot.setAttribute('fill', c.color || '#999');
          g.appendChild(dot);
          const ini = document.createElementNS(NS, 'text');
          ini.setAttribute('x', cx); ini.setAttribute('y', y - 1);
          ini.setAttribute('class', 'emap-ini');
          ini.textContent = (c.name || '?').trim().charAt(0);
          g.appendChild(ini);
          cx += step;
        }
        if (extra) {
          const more = document.createElementNS(NS, 'text');
          more.setAttribute('x', cx + 2); more.setAttribute('y', y - 1);
          more.setAttribute('class', 'emap-sub');
          more.textContent = `+${extra}`;
          g.appendChild(more);
        }
      }

      nodesG.appendChild(g);
      bindNodeDrag(g, ev);
    }
  }

  function bindNodeDrag(g, ev) {
    let dragging = false, moved = false, start = null, orig = null;
    g.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); // กันไม่ให้ไปเรียกการเลื่อนผัง
      dragging = true; moved = false;
      start = { x: e.clientX, y: e.clientY };
      orig = { ...positions[ev.id] };
      g.setPointerCapture(e.pointerId);
    });
    g.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = (e.clientX - start.x) / view.s, dy = (e.clientY - start.y) / view.s;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      positions[ev.id] = { x: orig.x + dx, y: orig.y + dy };
      g.setAttribute('transform', `translate(${positions[ev.id].x},${positions[ev.id].y})`);
      drawEdges();
    });
    g.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      if (moved) saveLayout();
      else editEventModal(ev, events, places, chars, ctx, rerender, chapters); // แตะ = แก้ไข
    });
  }

  bindPanZoom(svg, view, applyView);

  const zoomBtn = (f) => {
    const w = svg.clientWidth / 2, h = svg.clientHeight / 2;
    const s = clampZoom(view.s * f), k = s / view.s;
    view.x = w - (w - view.x) * k;
    view.y = h - (h - view.y) * k;
    view.s = s;
    applyView();
  };
  host.querySelector('#ez-in').onclick = () => zoomBtn(1.25);
  host.querySelector('#ez-out').onclick = () => zoomBtn(0.8);
  host.querySelector('#ez-fit').onclick = () => fit();

  host.querySelector('#btn-add-link').onclick = () => {
    if (events.length < 2) { toast('ต้องมีเหตุการณ์อย่างน้อย 2 อัน'); return; }
    addLinkModal(events, ctx, rerender);
  };
  host.querySelector('#btn-add-ev').onclick = () => addEvent();

  drawEdges();
  drawNodes();
  fit();

  // เพิ่มเหตุการณ์ใหม่ แล้ววางกลางจอที่กำลังมองอยู่
  function addEvent() {
    editEventModal(null, events, places, chars, ctx, async (created) => {
      if (created) {
        const sv = host.querySelector('#esvg');
        const pos = sv
          ? { x: (sv.clientWidth / 2 - view.x) / view.s, y: (sv.clientHeight / 2 - view.y) / view.s }
          : defaultPos(events.length);
        const cur = (await get('eventLayout', ctx.storyId)) || { storyId: ctx.storyId, positions: {} };
        cur.positions[created.id] = pos;
        await dbPut('eventLayout', cur);
      }
      rerender();
    }, chapters);
  }
}

function evSelectHtml(id, events, selected) {
  return `<select class="select" id="${id}">
    ${events.map((e) => `<option value="${e.id}" ${e.id === selected ? 'selected' : ''}>${esc(cut(e.title || 'ไม่มีชื่อ', 30))}</option>`).join('')}
  </select>`;
}

function linkStyleFields(data) {
  return `
    <div class="field"><label>ป้ายกำกับเส้น</label>
      <input class="input" id="l-label" value="${esc(data.label || '')}" placeholder="เช่น นำไปสู่ / เกิดพร้อมกัน / ย้อนอดีต / ปูเรื่อง"></div>
    <div class="field"><label>ลักษณะเส้น</label>
      <div class="seg" id="l-style">
        <button type="button" data-d="0" class="${data.dashed ? '' : 'active'}">── เส้นทึบ</button>
        <button type="button" data-d="1" class="${data.dashed ? 'active' : ''}">╌╌ เส้นประ</button>
      </div></div>
    <div class="field"><label>สีเส้น</label>${colorPickerHtml(data.color || PALETTE[8])}</div>`;
}

function bindLinkStyle(body, state) {
  body.querySelectorAll('#l-style button').forEach((b) => {
    b.onclick = () => {
      body.querySelectorAll('#l-style button').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      state.dashed = b.dataset.d === '1';
    };
  });
  bindColorPicker(body, (c) => { state.color = c; });
}

function addLinkModal(events, ctx, onDone) {
  openModal({
    title: 'เชื่อมลูกศรระหว่างเหตุการณ์',
    render: (body, close) => {
      const state = { dashed: false, color: PALETTE[8] };
      body.innerHTML = `
        <div class="field"><label>จากเหตุการณ์</label>${evSelectHtml('l-from', events, events[0].id)}</div>
        <div style="text-align:center;font-size:20px;color:var(--text-3);margin:-6px 0 8px">↓</div>
        <div class="field"><label>ไปเหตุการณ์ (ปลายลูกศร)</label>${evSelectHtml('l-to', events, (events[1] || events[0]).id)}</div>
        ${linkStyleFields(state)}
        <button class="btn btn-primary btn-block" id="l-save">เชื่อม</button>`;
      bindLinkStyle(body, state);
      body.querySelector('#l-save').onclick = async () => {
        const fromId = body.querySelector('#l-from').value;
        const toId = body.querySelector('#l-to').value;
        if (fromId === toId) { toast('เลือกเหตุการณ์คนละอัน'); return; }
        await createEventLink(ctx.storyId, { fromId, toId, label: body.querySelector('#l-label').value.trim(), color: state.color, dashed: state.dashed });
        close();
        onDone();
      };
    },
  });
}

function editLinkModal(link, events, onDone) {
  const name = (id) => cut(events.find((e) => e.id === id)?.title || '?', 16);
  openModal({
    title: `${name(link.fromId)} → ${name(link.toId)}`,
    render: (body, close) => {
      const state = { dashed: !!link.dashed, color: link.color };
      body.innerHTML = `
        ${linkStyleFields(link)}
        <button class="btn btn-primary btn-block" id="l-save">บันทึก</button>
        <button class="btn btn-ghost btn-block" id="l-swap" style="margin-top:8px">🔄 กลับหัวลูกศร</button>
        <button class="btn btn-ghost btn-block" id="l-del" style="margin-top:8px;color:var(--danger)">ลบเส้นเชื่อมนี้</button>`;
      bindLinkStyle(body, state);
      const save = async () => {
        link.label = body.querySelector('#l-label').value.trim();
        link.color = state.color;
        link.dashed = state.dashed;
        await put('eventLinks', link);
      };
      body.querySelector('#l-save').onclick = async () => { await save(); close(); onDone(); };
      body.querySelector('#l-swap').onclick = async () => {
        [link.fromId, link.toId] = [link.toId, link.fromId];
        await save();
        close();
        onDone();
      };
      body.querySelector('#l-del').onclick = async () => {
        const ok = await confirmDialog('ลบเส้นเชื่อมนี้?', { okText: 'ลบ', danger: true });
        if (!ok) return;
        await dbDelete('eventLinks', link.id);
        close();
        onDone();
      };
    },
  });
}
