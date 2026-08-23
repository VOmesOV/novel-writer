// more.js — แท็บอื่น ๆ: สถิติ, สำรองข้อมูล, ถังขยะ, ตั้งค่า
import { getSettings, saveSettings, listTrash, restoreItem, hardDelete } from '../store.js';
import { esc, openModal, confirmDialog, toast, fmtDate } from './components.js';
import { renderStatsCard } from './stats.js';
import { openExportModal, openImportModal, exportStoryTxt } from './backup.js';
import { applyTheme } from '../app.js';

const STORE_LABEL = {
  stories: '📖 เรื่อง', chapters: '📄 ตอน', ideas: '💡 ไอเดีย',
  characters: '👤 ตัวละคร', places: '🗺 สถานที่', events: '⏱ เหตุการณ์',
  worldNotes: '🌍 ข้อมูลโลก',
};

export async function render(main, ctx) {
  const settings = await getSettings();
  main.innerHTML = `
    <div class="section-title">เป้าหมาย & สถิติการเขียน</div>
    <div id="stats-host"></div>
    <div class="section-title">สำรองข้อมูล</div>
    <div class="card menu-list">
      <button class="menu-item" id="m-export">
        <span class="mi-icon">💾</span>
        <span class="mi-label">สำรองข้อมูลทั้งหมด<div class="mi-note">${settings.lastBackupAt ? 'ล่าสุด ' + fmtDate(settings.lastBackupAt) : 'ยังไม่เคยสำรอง — แนะนำให้ทำเลย'}</div></span>
        <span style="color:var(--text-3)">›</span>
      </button>
      <button class="menu-item" id="m-import">
        <span class="mi-icon">📂</span><span class="mi-label">กู้คืนจากไฟล์สำรอง</span><span style="color:var(--text-3)">›</span>
      </button>
      <button class="menu-item" id="m-txt">
        <span class="mi-icon">📤</span>
        <span class="mi-label">ส่งออกเรื่องนี้เป็น .txt<div class="mi-note">รวมทุกตอน คั่นหัวข้อให้อ่านง่าย</div></span>
        <span style="color:var(--text-3)">›</span>
      </button>
    </div>
    <div class="section-title">ทั่วไป</div>
    <div class="card menu-list">
      <button class="menu-item" id="m-trash">
        <span class="mi-icon">🗑</span>
        <span class="mi-label">ถังขยะ<div class="mi-note">ของที่ลบไว้ กู้คืนได้ภายใน 30 วัน</div></span>
        <span style="color:var(--text-3)">›</span>
      </button>
      <button class="menu-item" id="m-theme">
        <span class="mi-icon">🎨</span>
        <span class="mi-label">ธีม<div class="mi-note">${{ system: 'ตามระบบ', light: 'สว่าง', dark: 'มืด' }[settings.theme || 'system']}</div></span>
        <span style="color:var(--text-3)">›</span>
      </button>
      <button class="menu-item" id="m-font">
        <span class="mi-icon">🔠</span>
        <span class="mi-label">ขนาดตัวอักษรหน้าเขียน<div class="mi-note">${settings.fontSize || 18}px</div></span>
        <span style="color:var(--text-3)">›</span>
      </button>
      <button class="menu-item" id="m-indent">
        <span class="mi-icon">↪️</span>
        <span class="mi-label">ย่อหน้าอัตโนมัติเมื่อขึ้นบรรทัดใหม่<div class="mi-note">${settings.autoIndent !== false ? 'เปิดอยู่ — กด Enter แล้วเยื้องให้เอง' : 'ปิดอยู่'}</div></span>
        <span style="color:${settings.autoIndent !== false ? 'var(--ok)' : 'var(--text-3)'};font-size:13px;font-weight:700">${settings.autoIndent !== false ? 'เปิด' : 'ปิด'}</span>
      </button>
    </div>
    <p style="font-size:12px;color:var(--text-3);margin-top:18px;line-height:1.7">
      ข้อมูลทั้งหมดเก็บอยู่ในเครื่องนี้ ไม่ผ่านเซิร์ฟเวอร์<br>
      อย่าลบไอคอนแอปหรือล้างข้อมูล Safari โดยไม่สำรองก่อน<br>
      สำรองไฟล์ลง iCloud Drive สม่ำเสมอ = งานไม่หายแม้เครื่องหาย</p>`;

  renderStatsCard(main.querySelector('#stats-host'), ctx);

  main.querySelector('#m-export').onclick = () => openExportModal();
  main.querySelector('#m-import').onclick = () => openImportModal();
  main.querySelector('#m-txt').onclick = () => exportStoryTxt(ctx.story);
  main.querySelector('#m-trash').onclick = () => openTrashModal(() => render(main, ctx));

  main.querySelector('#m-indent').onclick = async () => {
    const on = settings.autoIndent !== false;
    await saveSettings({ autoIndent: !on });
    toast(!on ? 'เปิดย่อหน้าอัตโนมัติแล้ว' : 'ปิดย่อหน้าอัตโนมัติแล้ว');
    render(main, ctx);
  };

  main.querySelector('#m-theme').onclick = () => {
    openModal({
      title: 'ธีม',
      render: (body, close) => {
        const cur = settings.theme || 'system';
        body.innerHTML = `
          <div class="seg" id="th-seg">
            <button data-t="system" class="${cur === 'system' ? 'active' : ''}">🌗 ตามระบบ</button>
            <button data-t="light" class="${cur === 'light' ? 'active' : ''}">☀️ สว่าง</button>
            <button data-t="dark" class="${cur === 'dark' ? 'active' : ''}">🌙 มืด</button>
          </div>`;
        body.querySelectorAll('#th-seg button').forEach((b) => {
          b.onclick = async () => {
            const s = await saveSettings({ theme: b.dataset.t });
            applyTheme(s);
            close();
            render(main, ctx);
          };
        });
      },
    });
  };

  main.querySelector('#m-font').onclick = () => {
    openModal({
      title: 'ขนาดตัวอักษรหน้าเขียน',
      render: (body, close) => {
        const cur = settings.fontSize || 18;
        body.innerHTML = `
          <div style="text-align:center;margin-bottom:10px">
            <span id="fs-preview" style="font-size:${cur}px">ตัวอย่างขนาดตัวอักษร</span></div>
          <input type="range" min="15" max="24" step="1" value="${cur}" id="fs-range" style="width:100%">
          <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-3)"><span>เล็ก</span><span>ใหญ่</span></div>
          <button class="btn btn-primary btn-block" id="fs-save" style="margin-top:14px">บันทึก</button>`;
        const range = body.querySelector('#fs-range');
        range.oninput = () => {
          body.querySelector('#fs-preview').style.fontSize = range.value + 'px';
        };
        body.querySelector('#fs-save').onclick = async () => {
          const s = await saveSettings({ fontSize: Number(range.value) });
          applyTheme(s);
          close();
          render(main, ctx);
        };
      },
    });
  };
}

function openTrashModal(onDone) {
  openModal({
    title: 'ถังขยะ',
    full: true,
    onClose: onDone,
    render: async (body) => {
      const draw = async () => {
        const trash = await listTrash();
        if (!trash.length) {
          body.innerHTML = `<div class="empty-state"><div class="big">🗑</div><p>ถังขยะว่าง<br>ของที่ลบจะอยู่ที่นี่ 30 วันก่อนถูกลบถาวร</p></div>`;
          return;
        }
        body.innerHTML = trash.map((t, i) => `
          <div class="trash-item">
            <div class="trash-info">
              <div class="trash-name">${STORE_LABEL[t.store] || t.store} · ${esc(t.item.title || t.item.name || 'ไม่มีชื่อ')}</div>
              <div class="trash-meta">ลบเมื่อ ${fmtDate(t.item.deletedAt)}</div>
            </div>
            <button class="btn btn-soft btn-sm" data-restore="${i}">กู้คืน</button>
            <button class="btn btn-ghost btn-sm" data-purge="${i}" style="color:var(--danger)">ลบถาวร</button>
          </div>`).join('');
        body.querySelectorAll('[data-restore]').forEach((btn) => {
          btn.onclick = async () => {
            const t = trash[Number(btn.dataset.restore)];
            await restoreItem(t.store, t.item);
            toast('กู้คืนแล้ว');
            draw();
          };
        });
        body.querySelectorAll('[data-purge]').forEach((btn) => {
          btn.onclick = async () => {
            const t = trash[Number(btn.dataset.purge)];
            const ok = await confirmDialog('ลบถาวร? กู้คืนไม่ได้อีก', { okText: 'ลบถาวร', danger: true });
            if (!ok) return;
            await hardDelete(t.store, t.item);
            toast('ลบถาวรแล้ว');
            draw();
          };
        });
      };
      await draw();
    },
  });
}
