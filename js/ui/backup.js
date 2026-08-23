// backup.js — สำรอง/กู้คืนข้อมูลทั้งแอปเป็นไฟล์ .json + ส่งออกทั้งเรื่อง .txt
import { dbGetAll, dbClear, dbBulkPut, ALL_STORES } from '../db.js';
import { saveSettings, listChapters } from '../store.js';
import { openModal, confirmDialog, toast, downloadFile } from './components.js';

const FORMAT_VERSION = 1;

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result); // data URL
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

async function base64ToBlob(dataUrl) {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function exportAll(includeImages) {
  const data = {};
  for (const store of ALL_STORES) {
    if (store === 'images') continue;
    data[store] = await dbGetAll(store);
  }
  if (includeImages) {
    const images = await dbGetAll('images');
    data.images = [];
    for (const img of images) {
      data.images.push({ ...img, blob: undefined, b64: await blobToBase64(img.blob) });
    }
  } else {
    data.images = [];
  }
  const payload = { app: 'webwriter', version: FORMAT_VERSION, exportedAt: Date.now(), data };
  const date = new Date().toISOString().slice(0, 10);
  downloadFile(`นิยาย-สำรอง-${date}.json`, JSON.stringify(payload), 'application/json');
  await saveSettings({ lastBackupAt: Date.now(), backupBannerHiddenAt: null });
}

export function openExportModal() {
  openModal({
    title: 'สำรองข้อมูลทั้งหมด',
    render: (body, close) => {
      body.innerHTML = `
        <p style="font-size:14px;color:var(--text-2);margin-bottom:14px">
          จะได้ไฟล์ .json ไฟล์เดียว รวมทุกเรื่อง ทุกตอน ไอเดีย ตัวละคร ไทม์ไลน์ และสถิติ<br><br>
          <b>บน iPhone:</b> หลังกดสำรอง เลือก "บันทึกลงไฟล์" (Save to Files) แล้วเก็บไว้ใน iCloud Drive — ต่อให้เครื่องหายก็กู้คืนได้</p>
        <label style="display:flex;align-items:center;gap:8px;margin-bottom:16px;font-size:14.5px">
          <input type="checkbox" id="inc-img" checked style="width:18px;height:18px"> รวมรูปภาพด้วย (ไฟล์ใหญ่ขึ้น)</label>
        <button class="btn btn-primary btn-block" id="do-export">💾 สำรองข้อมูลเดี๋ยวนี้</button>`;
      body.querySelector('#do-export').onclick = async () => {
        const btn = body.querySelector('#do-export');
        btn.textContent = 'กำลังเตรียมไฟล์…';
        btn.disabled = true;
        try {
          await exportAll(body.querySelector('#inc-img').checked);
          toast('สร้างไฟล์สำรองแล้ว');
          close();
        } catch (err) {
          console.error(err);
          toast('สำรองไม่สำเร็จ ลองใหม่อีกครั้ง');
          btn.textContent = '💾 สำรองข้อมูลเดี๋ยวนี้';
          btn.disabled = false;
        }
      };
    },
  });
}

export function openImportModal(onDone) {
  openModal({
    title: 'กู้คืนจากไฟล์สำรอง',
    render: (body, close) => {
      body.innerHTML = `
        <p style="font-size:14px;color:var(--text-2);margin-bottom:14px">
          เลือกไฟล์สำรอง (.json) ที่เคยบันทึกไว้<br>
          ⚠️ ข้อมูลที่อยู่ในแอปตอนนี้จะถูก<b>แทนที่ทั้งหมด</b>ด้วยข้อมูลในไฟล์</p>
        <label class="photo-pick"><span>📂 แตะเพื่อเลือกไฟล์สำรอง</span>
          <input type="file" accept=".json,application/json" id="imp-file" class="file-hidden"></label>`;
      body.querySelector('#imp-file').onchange = async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        let payload;
        try {
          payload = JSON.parse(await f.text());
          if (payload.app !== 'webwriter' || !payload.data) throw new Error('bad');
        } catch {
          toast('ไฟล์นี้ไม่ใช่ไฟล์สำรองของแอป');
          return;
        }
        const d = new Date(payload.exportedAt);
        const ok = await confirmDialog(
          `กู้คืนจากไฟล์วันที่ ${d.toLocaleDateString('th-TH')} ${d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}?\n\nข้อมูลปัจจุบันทั้งหมดจะถูกแทนที่`,
          { okText: 'กู้คืน', danger: true }
        );
        if (!ok) return;
        try {
          for (const store of ALL_STORES) await dbClear(store);
          for (const store of ALL_STORES) {
            if (store === 'images') continue;
            if (payload.data[store]) await dbBulkPut(store, payload.data[store]);
          }
          for (const img of payload.data.images || []) {
            const blob = await base64ToBlob(img.b64);
            await dbBulkPut('images', [{ id: img.id, storyId: img.storyId, blob, type: img.type, createdAt: img.createdAt }]);
          }
          toast('กู้คืนสำเร็จ');
          close();
          location.hash = '#/';
          setTimeout(() => location.reload(), 300);
          onDone && onDone();
        } catch (err) {
          console.error(err);
          toast('กู้คืนไม่สำเร็จ');
        }
      };
    },
  });
}

export async function exportStoryTxt(story) {
  const chapters = await listChapters(story.id);
  if (!chapters.length) {
    toast('เรื่องนี้ยังไม่มีตอน');
    return;
  }
  const text = `${story.title}\n${'='.repeat(30)}\n\n` +
    chapters.map((c) => `${c.title}\n${'-'.repeat(20)}\n\n${c.content || ''}`).join('\n\n\n');
  const safe = story.title.replace(/[\\/:*?"<>|]/g, '_');
  downloadFile(`${safe}.txt`, text);
}
