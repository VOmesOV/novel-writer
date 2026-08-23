// components.js — UI helpers: modal, confirm, toast, action sheet, utils
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function debounce(fn, ms) {
  let t = null;
  const wrapped = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
  wrapped.flush = (...args) => { clearTimeout(t); fn(...args); };
  wrapped.cancel = () => clearTimeout(t);
  return wrapped;
}

export function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `วันนี้ ${time}`;
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }) + ' ' + time;
}

export const PALETTE = ['#e8618c', '#f09a3e', '#e5c343', '#5fb85f', '#4fb3bf', '#5b8def', '#8b7cf6', '#a78bfa', '#9aa0a6'];

// ---------- toast ----------
let toastTimer = null;
export function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

// ---------- modal (sheet จากล่าง) ----------
let modalZ = 100;
export function openModal({ title, render, onClose, full = false }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.style.zIndex = modalZ++;
  const modal = document.createElement('div');
  modal.className = 'modal' + (full ? ' modal-full' : '');
  modal.innerHTML = `
    <div class="modal-head">
      <div class="modal-title">${esc(title || '')}</div>
      <button class="icon-btn modal-close" aria-label="ปิด">✕</button>
    </div>
    <div class="modal-body"></div>`;
  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);
  document.body.classList.add('no-scroll');

  const close = () => {
    backdrop.classList.add('closing');
    setTimeout(() => {
      backdrop.remove();
      if (!document.querySelector('.modal-backdrop')) document.body.classList.remove('no-scroll');
      onClose && onClose();
    }, 180);
  };
  modal.querySelector('.modal-close').onclick = close;
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  requestAnimationFrame(() => backdrop.classList.add('open'));

  const body = modal.querySelector('.modal-body');
  render(body, close);
  return close;
}

// ---------- confirm ----------
export function confirmDialog(message, { okText = 'ตกลง', danger = false } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop confirm-backdrop open';
    backdrop.style.zIndex = modalZ++;
    backdrop.innerHTML = `
      <div class="confirm-box">
        <div class="confirm-msg">${esc(message)}</div>
        <div class="confirm-actions">
          <button class="btn btn-ghost" data-a="no">ยกเลิก</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-a="yes">${esc(okText)}</button>
        </div>
      </div>`;
    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', (e) => {
      const a = e.target.dataset && e.target.dataset.a;
      if (a || e.target === backdrop) {
        backdrop.remove();
        resolve(a === 'yes');
      }
    });
  });
}

// ---------- action sheet (เมนูจากล่างสไตล์ iOS) ----------
export function actionSheet(items) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop open';
    backdrop.style.zIndex = modalZ++;
    const sheet = document.createElement('div');
    sheet.className = 'action-sheet';
    sheet.innerHTML =
      items.map((it, i) => `<button class="as-item ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon ? it.icon + ' ' : ''}${esc(it.label)}</button>`).join('') +
      `<button class="as-item as-cancel" data-i="-1">ยกเลิก</button>`;
    backdrop.appendChild(sheet);
    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', (e) => {
      const btn = e.target.closest('.as-item');
      if (btn || e.target === backdrop) {
        backdrop.remove();
        const i = btn ? Number(btn.dataset.i) : -1;
        resolve(i >= 0 ? items[i] : null);
        if (i >= 0 && items[i].onSelect) items[i].onSelect();
      }
    });
  });
}

// ---------- color picker (แถบสีให้เลือก) ----------
export function colorPickerHtml(selected) {
  return `<div class="color-row">` + PALETTE.map((c) =>
    `<button type="button" class="color-dot ${c === selected ? 'sel' : ''}" data-color="${c}" style="background:${c}"></button>`
  ).join('') + `</div>`;
}
export function bindColorPicker(container, onPick) {
  container.querySelectorAll('.color-dot').forEach((dot) => {
    dot.onclick = () => {
      container.querySelectorAll('.color-dot').forEach((d) => d.classList.remove('sel'));
      dot.classList.add('sel');
      onPick(dot.dataset.color);
    };
  });
}

// ---------- เลื่อน/ซูมผัง (ลากนิ้วเดียว = เลื่อน, สองนิ้ว = ย่อ-ขยาย, ล้อเมาส์ = ซูม) ----------
export const clampZoom = (s) => Math.min(3, Math.max(0.25, s));

export function bindPanZoom(svg, view, onChange) {
  const pts = new Map();
  let mode = null, start = null;

  const beginPan = (x, y) => {
    mode = 'pan';
    start = { px: x, py: y, vx: view.x, vy: view.y };
  };
  const beginPinch = () => {
    const [a, b] = [...pts.values()];
    const r = svg.getBoundingClientRect();
    mode = 'pinch';
    start = {
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      mx: (a.x + b.x) / 2 - r.left,
      my: (a.y + b.y) / 2 - r.top,
      vx: view.x, vy: view.y, vs: view.s,
    };
  };
  // ซูมโดยยึดจุดกลางนิ้ว/เคอร์เซอร์ไว้กับที่
  const zoomAt = (mx, my, s, base) => {
    const k = s / base.vs;
    view.s = s;
    view.x = mx - (mx - base.vx) * k;
    view.y = my - (my - base.vy) * k;
    onChange();
  };

  svg.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svg.setPointerCapture(e.pointerId);
    if (pts.size >= 2) beginPinch();
    else beginPan(e.clientX, e.clientY);
  });

  svg.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === 'pinch' && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      zoomAt(start.mx, start.my, clampZoom(start.vs * (dist / start.dist)), start);
    } else if (mode === 'pan' && pts.size === 1) {
      view.x = start.vx + (e.clientX - start.px);
      view.y = start.vy + (e.clientY - start.py);
      onChange();
    }
  });

  const end = (e) => {
    pts.delete(e.pointerId);
    if (pts.size === 1) {
      const [p] = [...pts.values()];
      beginPan(p.x, p.y); // ยกนิ้วไปหนึ่ง → กลับไปโหมดลาก
    } else if (!pts.size) mode = null;
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = svg.getBoundingClientRect();
    const base = { vx: view.x, vy: view.y, vs: view.s };
    zoomAt(e.clientX - r.left, e.clientY - r.top, clampZoom(view.s * (e.deltaY < 0 ? 1.1 : 1 / 1.1)), base);
  }, { passive: false });
}

// ---------- ดาวน์โหลดไฟล์ ----------
export function downloadFile(filename, content, type = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: type + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}
