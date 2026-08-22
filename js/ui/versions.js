// versions.js — ประวัติเวอร์ชันของตอน + กู้คืน
import { listVersions, saveVersion } from '../store.js';
import { esc, fmtDate, openModal, confirmDialog, toast } from './components.js';
import { fmtNum } from '../wordcount.js';

export function openVersionsModal(chapter, onRestored) {
  openModal({
    title: `ประวัติ: ${chapter.title}`,
    full: true,
    render: async (body, close) => {
      const versions = await listVersions(chapter.id);
      if (!versions.length) {
        body.innerHTML = `<div class="empty-state"><div class="big">🕐</div><p>ยังไม่มีเวอร์ชันเก่า<br>ระบบจะเก็บให้อัตโนมัติเมื่อเริ่มแก้ตอนในแต่ละวัน<br>หรือกด "บันทึกเวอร์ชันตอนนี้" จากเมนูของตอน</p></div>`;
        return;
      }
      body.innerHTML = versions.map((v, i) => `
        <div class="ver-item" data-i="${i}">
          <div class="ver-head">
            <span class="ver-date">${fmtDate(v.savedAt)}</span>
            ${v.label ? `<span class="ver-tag">${esc(v.label)}</span>` : ''}
            <span class="ver-wc">${fmtNum(v.wordCount)} คำ</span>
          </div>
          <div class="ver-preview">${esc((v.content || '').slice(0, 160))}</div>
          <div style="display:flex;gap:8px;margin-top:8px">
            <button class="btn btn-ghost btn-sm" data-view="${i}">อ่าน</button>
            <button class="btn btn-soft btn-sm" data-restore="${i}">กู้คืนเวอร์ชันนี้</button>
          </div>
        </div>`).join('');

      body.querySelectorAll('[data-view]').forEach((btn) => {
        btn.onclick = () => {
          const v = versions[Number(btn.dataset.view)];
          openModal({
            title: `${fmtDate(v.savedAt)} · ${fmtNum(v.wordCount)} คำ`,
            full: true,
            render: (b2) => {
              b2.innerHTML = `<div style="white-space:pre-wrap;font-size:16px;line-height:1.9">${esc(v.content || '')}</div>`;
            },
          });
        };
      });

      body.querySelectorAll('[data-restore]').forEach((btn) => {
        btn.onclick = async () => {
          const v = versions[Number(btn.dataset.restore)];
          const ok = await confirmDialog(
            `กู้คืนเวอร์ชัน ${fmtDate(v.savedAt)} (${fmtNum(v.wordCount)} คำ)?\nเนื้อหาปัจจุบันจะถูกเก็บเป็นเวอร์ชันไว้ให้ก่อน ไม่หายไปไหน`,
            { okText: 'กู้คืน' }
          );
          if (!ok) return;
          await saveVersion(chapter, 'ก่อนกู้คืน');
          chapter.content = v.content;
          close();
          toast('กู้คืนแล้ว');
          onRestored && onRestored();
        };
      });
    },
  });
}
