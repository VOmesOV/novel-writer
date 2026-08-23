// graph.js — ผังความสัมพันธ์ตัวละคร: node ลากได้, เส้นเชื่อมมีป้าย, ซูม/แพนได้
import { listCharacters, listRelations, createRelation, put, get, listPhases, imageUrl } from '../store.js';
import { esc, openModal, confirmDialog, toast, debounce, PALETTE, colorPickerHtml, bindColorPicker } from './components.js';
import { dbPut, dbDelete } from '../db.js';

const R = 27; // รัศมี node

export async function render(host, ctx) {
  const [chars, relations, layout] = await Promise.all([
    listCharacters(ctx.storyId),
    listRelations(ctx.storyId),
    get('graphLayout', ctx.storyId),
  ]);

  if (!chars.length) {
    host.innerHTML = `<div class="empty-state"><div class="big">🕸</div>
      <p>ผังความสัมพันธ์จะแสดงเมื่อมีตัวละคร<br>เพิ่มตัวละครได้ที่แท็บ "โลก"</p></div>`;
    return;
  }

  // ตำแหน่ง node: ใช้ที่บันทึกไว้ ถ้าไม่มีจัดเรียงเป็นวงกลม
  const positions = (layout && layout.positions) || {};
  const cx = 200, cy = 200, radius = Math.max(110, chars.length * 26);
  chars.forEach((c, i) => {
    if (!positions[c.id]) {
      const a = (i / chars.length) * Math.PI * 2 - Math.PI / 2;
      positions[c.id] = { x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) };
    }
  });

  host.innerHTML = `
    <div class="graph-wrap" id="gwrap">
      <svg id="gsvg"><g id="gworld"><g id="gedges"></g><g id="gnodes"></g></g></svg>
      <div class="graph-zoom">
        <button id="z-in">+</button>
        <button id="z-out">−</button>
      </div>
    </div>
    <div style="font-size:12px;color:var(--text-3);margin:8px 2px">ลากตัวละครเพื่อจัดผัง · แตะป้ายเส้นเพื่อแก้ไข · ลากพื้นว่างเพื่อเลื่อน</div>
    <button class="btn btn-primary btn-block" id="btn-add-rel" style="margin-top:4px">+ เพิ่มความสัมพันธ์</button>`;

  const svg = host.querySelector('#gsvg');
  const world = host.querySelector('#gworld');
  const edgesG = host.querySelector('#gedges');
  const nodesG = host.querySelector('#gnodes');

  let view = { x: 40, y: 40, s: 1 };
  // จัดให้เห็นทั้งผังตอนเปิด
  const fit = () => {
    const xs = chars.map((c) => positions[c.id].x), ys = chars.map((c) => positions[c.id].y);
    const minX = Math.min(...xs) - 60, maxX = Math.max(...xs) + 60;
    const minY = Math.min(...ys) - 60, maxY = Math.max(...ys) + 70;
    const w = svg.clientWidth || 360, h = svg.clientHeight || 400;
    const s = Math.min(1.4, w / (maxX - minX), h / (maxY - minY));
    view = { s, x: (w - (maxX + minX) * s) / 2, y: (h - (maxY + minY) * s) / 2 };
    applyView();
  };
  const applyView = () => {
    world.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.s})`);
  };

  const saveLayout = debounce(() => {
    dbPut('graphLayout', { storyId: ctx.storyId, positions });
  }, 800);

  // ---------- วาดเส้น ----------
  const NS = 'http://www.w3.org/2000/svg';
  function drawEdges() {
    edgesG.innerHTML = '';
    for (const rel of relations) {
      const a = positions[rel.fromId], b = positions[rel.toId];
      if (!a || !b) continue;
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', a.x); line.setAttribute('y1', a.y);
      line.setAttribute('x2', b.x); line.setAttribute('y2', b.y);
      line.setAttribute('stroke', rel.color || '#999');
      line.setAttribute('stroke-width', '2');
      line.setAttribute('stroke-linecap', 'round');
      edgesG.appendChild(line);

      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const label = document.createElementNS(NS, 'text');
      label.setAttribute('x', mx); label.setAttribute('y', my - 4);
      label.setAttribute('class', 'graph-edge-label');
      label.textContent = rel.label || '·';
      label.style.cursor = 'pointer';
      label.addEventListener('click', (e) => { e.stopPropagation(); editRelationModal(rel, chars, ctx, refresh); });
      // ขยายพื้นที่กดของป้าย
      const hit = document.createElementNS(NS, 'circle');
      hit.setAttribute('cx', mx); hit.setAttribute('cy', my);
      hit.setAttribute('r', '16'); hit.setAttribute('fill', 'transparent');
      hit.addEventListener('click', (e) => { e.stopPropagation(); editRelationModal(rel, chars, ctx, refresh); });
      edgesG.appendChild(hit);
      edgesG.appendChild(label);
    }
  }

  // ---------- วาด node ----------
  const nodeEls = new Map();
  async function drawNodes() {
    nodesG.innerHTML = '';
    nodeEls.clear();
    const defs = document.createElementNS(NS, 'defs');
    nodesG.appendChild(defs);
    for (const c of chars) {
      const p = positions[c.id];
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'graph-node');
      g.setAttribute('transform', `translate(${p.x},${p.y})`);
      g.style.cursor = 'grab';

      const circle = document.createElementNS(NS, 'circle');
      circle.setAttribute('r', R);
      circle.setAttribute('fill', c.color || '#999');
      circle.setAttribute('stroke', 'var(--bg-card)');
      circle.setAttribute('stroke-width', '3');
      g.appendChild(circle);

      // avatar: รูปโปรไฟล์ก่อน ถ้าไม่มีใช้รูปช่วงแรกของตัวละคร
      let avatarUrl = c.imageId ? await imageUrl(c.imageId) : null;
      if (!avatarUrl) {
        const phases = await listPhases(c.id);
        const withImg = phases.find((ph) => ph.imageId);
        if (withImg) avatarUrl = await imageUrl(withImg.imageId);
      }
      if (avatarUrl) {
        const clipId = `clip-${c.id}`;
        const clip = document.createElementNS(NS, 'clipPath');
        clip.setAttribute('id', clipId);
        const cc = document.createElementNS(NS, 'circle');
        cc.setAttribute('r', R - 2);
        clip.appendChild(cc);
        defs.appendChild(clip);
        const img = document.createElementNS(NS, 'image');
        img.setAttribute('href', avatarUrl);
        img.setAttribute('x', -R); img.setAttribute('y', -R);
        img.setAttribute('width', R * 2); img.setAttribute('height', R * 2);
        img.setAttribute('preserveAspectRatio', 'xMidYMid slice');
        img.setAttribute('clip-path', `url(#${clipId})`);
        g.appendChild(img);
      } else {
        const init = document.createElementNS(NS, 'text');
        init.setAttribute('y', '6');
        init.setAttribute('style', 'fill:#fff;font-size:19px;font-weight:700');
        init.textContent = (c.name || '?').trim().charAt(0);
        g.appendChild(init);
      }

      const name = document.createElementNS(NS, 'text');
      name.setAttribute('y', R + 15);
      name.textContent = c.name || 'ไม่มีชื่อ';
      g.appendChild(name);

      nodesG.appendChild(g);
      nodeEls.set(c.id, g);
      bindNodeDrag(g, c);
    }
  }

  function refresh() {
    listRelations(ctx.storyId).then((rels) => {
      relations.length = 0;
      relations.push(...rels);
      drawEdges();
    });
  }

  // ---------- ลาก node ----------
  function bindNodeDrag(g, c) {
    let dragging = false, moved = false, start = null, orig = null;
    g.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      dragging = true; moved = false;
      start = { x: e.clientX, y: e.clientY };
      orig = { ...positions[c.id] };
      g.setPointerCapture(e.pointerId);
    });
    g.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = (e.clientX - start.x) / view.s, dy = (e.clientY - start.y) / view.s;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      positions[c.id] = { x: orig.x + dx, y: orig.y + dy };
      g.setAttribute('transform', `translate(${positions[c.id].x},${positions[c.id].y})`);
      drawEdges();
    });
    g.addEventListener('pointerup', () => {
      dragging = false;
      if (moved) saveLayout();
    });
  }

  // ---------- แพนพื้นหลัง ----------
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
  host.querySelector('#z-in').onclick = () => zoom(1.25);
  host.querySelector('#z-out').onclick = () => zoom(0.8);

  host.querySelector('#btn-add-rel').onclick = () => {
    if (chars.length < 2) { toast('ต้องมีตัวละครอย่างน้อย 2 ตัว'); return; }
    addRelationModal(chars, ctx, refresh);
  };

  drawEdges();
  await drawNodes();
  fit();
}

function charSelectHtml(id, chars, selected) {
  return `<select class="select" id="${id}">
    ${chars.map((c) => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.name || 'ไม่มีชื่อ')}</option>`).join('')}
  </select>`;
}

function addRelationModal(chars, ctx, onDone) {
  openModal({
    title: 'เพิ่มความสัมพันธ์',
    render: (body, close) => {
      body.innerHTML = `
        <div class="field"><label>จาก</label>${charSelectHtml('r-from', chars, chars[0].id)}</div>
        <div class="field"><label>ถึง</label>${charSelectHtml('r-to', chars, (chars[1] || chars[0]).id)}</div>
        <div class="field"><label>ความสัมพันธ์</label>
          <input class="input" id="r-label" placeholder="เช่น พี่น้อง / คู่รัก / ศัตรู / เพื่อนสนิท"></div>
        <div class="field"><label>สีเส้น</label>${colorPickerHtml(PALETTE[5])}</div>
        <button class="btn btn-primary btn-block" id="r-save">บันทึก</button>`;
      let color = PALETTE[5];
      bindColorPicker(body, (c) => { color = c; });
      body.querySelector('#r-save').onclick = async () => {
        const from = body.querySelector('#r-from').value;
        const to = body.querySelector('#r-to').value;
        if (from === to) { toast('เลือกตัวละครคนละตัว'); return; }
        await createRelation(ctx.storyId, from, to, body.querySelector('#r-label').value.trim(), color);
        close();
        onDone();
      };
    },
  });
}

function editRelationModal(rel, chars, ctx, onDone) {
  const name = (id) => chars.find((c) => c.id === id)?.name || '?';
  openModal({
    title: `${name(rel.fromId)} — ${name(rel.toId)}`,
    render: (body, close) => {
      body.innerHTML = `
        <div class="field"><label>ความสัมพันธ์</label>
          <input class="input" id="r-label" value="${esc(rel.label)}"></div>
        <div class="field"><label>สีเส้น</label>${colorPickerHtml(rel.color)}</div>
        <button class="btn btn-primary btn-block" id="r-save">บันทึก</button>
        <button class="btn btn-ghost btn-block" id="r-del" style="margin-top:8px;color:var(--danger)">ลบความสัมพันธ์นี้</button>`;
      let color = rel.color;
      bindColorPicker(body, (c) => { color = c; });
      body.querySelector('#r-save').onclick = async () => {
        rel.label = body.querySelector('#r-label').value.trim();
        rel.color = color;
        await put('relations', rel);
        close();
        onDone();
      };
      body.querySelector('#r-del').onclick = async () => {
        const ok = await confirmDialog('ลบความสัมพันธ์นี้?', { okText: 'ลบ', danger: true });
        if (!ok) return;
        await dbDelete('relations', rel.id);
        close();
        onDone();
      };
    },
  });
}
