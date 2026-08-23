// eventmap.js — ผังใยแมงมุมเหตุการณ์: การ์ดลากจัดผังอิสระ (คู่ขนาน/แตกแขนงได้) + เส้นเชื่อมมีป้าย
import { listEvents, listEventLinks, createEventLink, put, get } from '../store.js';
import { listPlaces, listCharacters } from '../store.js';
import { esc, openModal, confirmDialog, toast, debounce, PALETTE, colorPickerHtml, bindColorPicker } from './components.js';
import { dbPut, dbDelete } from '../db.js';
import { editEventModal } from './timeline.js';

const W = 132, H = 50; // ขนาดการ์ดเหตุการณ์
const NS = 'http://www.w3.org/2000/svg';

const cut = (s, n) => {
  s = (s || '').trim();
  return s.length > n ? s.slice(0, n) + '…' : s;
};

export async function render(host, ctx) {
  const [events, links, layout, places, chars] = await Promise.all([
    listEvents(ctx.storyId), listEventLinks(ctx.storyId), get('eventLayout', ctx.storyId),
    listPlaces(ctx.storyId), listCharacters(ctx.storyId),
  ]);
  const tracks = ctx.story.tracks || [];
  const trackOf = (id) => tracks.find((t) => t.id === id);

  if (!events.length) {
    host.innerHTML = `<div class="empty-state"><div class="big">🕸</div>
      <p>ผังใยจะแสดงเมื่อมีเหตุการณ์<br>เพิ่มเหตุการณ์ได้ในมุมมอง ⏱ เส้นเวลา<br>
      <span style="font-size:12.5px">ลากการ์ดวางตรงไหนก็ได้ — คู่ขนาน แตกแขนง วนกลับ ไม่ต้องเป็นเส้นตรง</span></p></div>`;
    return;
  }

  // ตำแหน่ง: ใช้ที่บันทึกไว้ ถ้าไม่มีวางสลับซ้ายขวาไล่ลงมา (ลากจัดเองต่อได้)
  const positions = (layout && layout.positions) || {};
  events.forEach((ev, i) => {
    if (!positions[ev.id]) positions[ev.id] = { x: 110 + (i % 2) * 180, y: 60 + i * 85 };
  });

  host.innerHTML = `
    <div class="graph-wrap" id="ewrap">
      <svg id="esvg"><g id="eworld"><g id="eedges"></g><g id="enodes"></g></g></svg>
      <div class="graph-zoom">
        <button id="ez-in">+</button>
        <button id="ez-out">−</button>
      </div>
    </div>
    <div style="font-size:12px;color:var(--text-3);margin:8px 2px">
      ลากการ์ดจัดผังอิสระ (คู่ขนาน/แตกแขนงได้) · แตะการ์ดเพื่อแก้ไข · แตะป้ายเส้นเพื่อแก้เส้นเชื่อม</div>
    <button class="btn btn-primary btn-block" id="btn-add-link" style="margin-top:4px">🔗 เชื่อมเหตุการณ์</button>`;

  const svg = host.querySelector('#esvg');
  const world = host.querySelector('#eworld');
  const edgesG = host.querySelector('#eedges');
  const nodesG = host.querySelector('#enodes');

  let view = { x: 20, y: 20, s: 1 };
  const applyView = () => world.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.s})`);
  const fit = () => {
    const xs = events.map((e) => positions[e.id].x), ys = events.map((e) => positions[e.id].y);
    const minX = Math.min(...xs) - W, maxX = Math.max(...xs) + W;
    const minY = Math.min(...ys) - H, maxY = Math.max(...ys) + H + 20;
    const w = svg.clientWidth || 360, h = svg.clientHeight || 400;
    const s = Math.min(1.3, w / (maxX - minX), h / (maxY - minY));
    view = { s, x: (w - (maxX + minX) * s) / 2, y: (h - (maxY + minY) * s) / 2 };
    applyView();
  };

  const saveLayout = debounce(() => {
    dbPut('eventLayout', { storyId: ctx.storyId, positions });
  }, 800);

  const rerender = () => render(host, ctx);

  // ---------- เส้นเชื่อม ----------
  function drawEdges() {
    edgesG.innerHTML = '';
    for (const link of links) {
      const a = positions[link.fromId], b = positions[link.toId];
      if (!a || !b) continue;
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', a.x); line.setAttribute('y1', a.y);
      line.setAttribute('x2', b.x); line.setAttribute('y2', b.y);
      line.setAttribute('stroke', link.color || '#999');
      line.setAttribute('stroke-width', '2');
      line.setAttribute('stroke-linecap', 'round');
      edgesG.appendChild(line);

      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const hit = document.createElementNS(NS, 'circle');
      hit.setAttribute('cx', mx); hit.setAttribute('cy', my);
      hit.setAttribute('r', '16'); hit.setAttribute('fill', 'transparent');
      hit.addEventListener('click', (e) => { e.stopPropagation(); editLinkModal(link, events, rerender); });
      edgesG.appendChild(hit);

      const label = document.createElementNS(NS, 'text');
      label.setAttribute('x', mx); label.setAttribute('y', my - 4);
      label.setAttribute('class', 'graph-edge-label');
      label.textContent = link.label || '·';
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
      const tr = trackOf(ev.trackId);
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('transform', `translate(${p.x},${p.y})`);
      g.style.cursor = 'grab';

      const rect = document.createElementNS(NS, 'rect');
      rect.setAttribute('x', -W / 2); rect.setAttribute('y', -H / 2);
      rect.setAttribute('width', W); rect.setAttribute('height', H);
      rect.setAttribute('rx', 11);
      rect.setAttribute('class', 'emap-card');
      rect.setAttribute('stroke', tr ? tr.color : 'var(--accent)');
      g.appendChild(rect);

      const title = document.createElementNS(NS, 'text');
      title.setAttribute('y', ev.timeLabel || tr ? '-2' : '5');
      title.setAttribute('class', 'emap-title');
      title.textContent = cut(ev.title || 'ไม่มีชื่อ', 12);
      g.appendChild(title);

      const subTxt = [ev.timeLabel, tr ? tr.name : ''].filter(Boolean).join(' · ');
      if (subTxt) {
        const sub = document.createElementNS(NS, 'text');
        sub.setAttribute('y', '15');
        sub.setAttribute('class', 'emap-sub');
        if (tr && !ev.timeLabel) sub.setAttribute('fill', tr.color);
        sub.textContent = cut(subTxt, 18);
        g.appendChild(sub);
      }

      nodesG.appendChild(g);
      bindNodeDrag(g, ev);
    }
  }

  function bindNodeDrag(g, ev) {
    let dragging = false, moved = false, start = null, orig = null;
    g.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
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
      else editEventModal(ev, events, places, chars, ctx, rerender); // แตะ = แก้ไข
    });
  }

  // ---------- แพน/ซูม ----------
  let panning = false, panStart = null, viewStart = null;
  svg.addEventListener('pointerdown', (e) => {
    panning = true;
    panStart = { x: e.clientX, y: e.clientY };
    viewStart = { ...view };
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!panning) return;
    view.x = viewStart.x + (e.clientX - panStart.x);
    view.y = viewStart.y + (e.clientY - panStart.y);
    applyView();
  });
  svg.addEventListener('pointerup', () => { panning = false; });

  const zoom = (f) => {
    const w = svg.clientWidth / 2, h = svg.clientHeight / 2;
    view.x = w - (w - view.x) * f;
    view.y = h - (h - view.y) * f;
    view.s *= f;
    applyView();
  };
  host.querySelector('#ez-in').onclick = () => zoom(1.25);
  host.querySelector('#ez-out').onclick = () => zoom(0.8);

  host.querySelector('#btn-add-link').onclick = () => {
    if (events.length < 2) { toast('ต้องมีเหตุการณ์อย่างน้อย 2 อัน'); return; }
    addLinkModal(events, ctx, rerender);
  };

  drawEdges();
  drawNodes();
  fit();
}

function evSelectHtml(id, events, selected) {
  return `<select class="select" id="${id}">
    ${events.map((e) => `<option value="${e.id}" ${e.id === selected ? 'selected' : ''}>${esc(cut(e.title || 'ไม่มีชื่อ', 30))}</option>`).join('')}
  </select>`;
}

function addLinkModal(events, ctx, onDone) {
  openModal({
    title: 'เชื่อมเหตุการณ์',
    render: (body, close) => {
      body.innerHTML = `
        <div class="field"><label>จากเหตุการณ์</label>${evSelectHtml('l-from', events, events[0].id)}</div>
        <div class="field"><label>ไปเหตุการณ์</label>${evSelectHtml('l-to', events, (events[1] || events[0]).id)}</div>
        <div class="field"><label>ป้ายกำกับเส้น</label>
          <input class="input" id="l-label" placeholder="เช่น นำไปสู่ / เกิดพร้อมกัน / ย้อนอดีต / ปูเรื่อง"></div>
        <div class="field"><label>สีเส้น</label>${colorPickerHtml(PALETTE[8])}</div>
        <button class="btn btn-primary btn-block" id="l-save">เชื่อม</button>`;
      let color = PALETTE[8];
      bindColorPicker(body, (c) => { color = c; });
      body.querySelector('#l-save').onclick = async () => {
        const from = body.querySelector('#l-from').value;
        const to = body.querySelector('#l-to').value;
        if (from === to) { toast('เลือกเหตุการณ์คนละอัน'); return; }
        await createEventLink(ctx.storyId, from, to, body.querySelector('#l-label').value.trim(), color);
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
      body.innerHTML = `
        <div class="field"><label>ป้ายกำกับเส้น</label>
          <input class="input" id="l-label" value="${esc(link.label)}"></div>
        <div class="field"><label>สีเส้น</label>${colorPickerHtml(link.color)}</div>
        <button class="btn btn-primary btn-block" id="l-save">บันทึก</button>
        <button class="btn btn-ghost btn-block" id="l-del" style="margin-top:8px;color:var(--danger)">ลบเส้นเชื่อมนี้</button>`;
      let color = link.color;
      bindColorPicker(body, (c) => { color = c; });
      body.querySelector('#l-save').onclick = async () => {
        link.label = body.querySelector('#l-label').value.trim();
        link.color = color;
        await put('eventLinks', link);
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
