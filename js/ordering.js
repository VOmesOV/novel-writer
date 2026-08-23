// ordering.js — เรียงลำดับเหตุการณ์จากผังโครงสร้าง
// หลักการ: ไล่ตามหัวลูกศร (เหตุการณ์ปลายลูกศรมาทีหลัง) → ถ้าเสมอกันดูตำแหน่งกล่องบนผัง (บนมาก่อน ซ้ายมาก่อน)
// เหตุการณ์ที่อยู่ชั้นเดียวกันและมีเส้นเชื่อม = เกิดขึ้นพร้อมกัน/ขนานกัน

const BAND = 60; // กล่องที่อยู่สูงต่างกันไม่เกินระดับนี้ถือว่าอยู่แถวเดียวกัน

export function orderEvents(events, links, positions = {}) {
  const byId = new Map(events.map((e) => [e.id, e]));
  const node = new Map(events.map((e) => [e.id, { next: [], indeg: 0, deg: 0 }]));

  for (const l of links) {
    if (l.fromId === l.toId || !byId.has(l.fromId) || !byId.has(l.toId)) continue;
    const f = node.get(l.fromId), t = node.get(l.toId);
    f.next.push(l.toId);
    t.indeg++;
    f.deg++; t.deg++;
  }

  // แบ่งชั้นแบบ Kahn: ชั้น 0 = ไม่มีลูกศรชี้เข้า
  const depth = new Map();
  const indeg = new Map([...node].map(([id, n]) => [id, n.indeg]));
  let frontier = events.filter((e) => indeg.get(e.id) === 0).map((e) => e.id);
  let d = 0;
  while (frontier.length) {
    const nextRow = [];
    for (const id of frontier) {
      depth.set(id, d);
      for (const nx of node.get(id).next) {
        indeg.set(nx, indeg.get(nx) - 1);
        if (indeg.get(nx) === 0) nextRow.push(nx);
      }
    }
    frontier = nextRow;
    d++;
  }
  // ที่เหลือคืออยู่ในวงวนกลับ — ไม่มีลำดับก่อนหลังชัดเจน ต่อท้ายไว้และไม่จับกลุ่ม
  const cyclic = new Set();
  for (const e of events) {
    if (!depth.has(e.id)) { depth.set(e.id, d); cyclic.add(e.id); }
  }

  const band = (id) => (positions[id] ? Math.round(positions[id].y / BAND) : 0);
  const px = (id) => (positions[id] ? positions[id].x : 0);

  const sorted = [...events].sort((a, b) =>
    (depth.get(a.id) - depth.get(b.id)) ||
    (band(a.id) - band(b.id)) ||
    (px(a.id) - px(b.id)) ||
    ((a.order || 0) - (b.order || 0))
  );

  // จับกลุ่ม "เกิดพร้อมกัน": ชั้นเดียวกัน และทั้งคู่มีเส้นเชื่อม (กล่องลอย ๆ ไม่จับกลุ่ม)
  const groups = [];
  for (const ev of sorted) {
    const last = groups[groups.length - 1];
    const together = last &&
      depth.get(last.events[0].id) === depth.get(ev.id) &&
      node.get(ev.id).deg > 0 && !cyclic.has(ev.id) &&
      node.get(last.events[0].id).deg > 0 && !cyclic.has(last.events[0].id);
    if (together) last.events.push(ev);
    else groups.push({ depth: depth.get(ev.id), events: [ev] });
  }

  return { sorted, groups, depth, cyclic, hasLinks: [...node.values()].some((n) => n.deg > 0) };
}
