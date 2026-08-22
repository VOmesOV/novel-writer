// home.js — หน้ารายการเรื่อง (multi-story)
import { listStories, createStory, saveStory, trashItem, listChapters, getSettings, saveSettings } from '../store.js';
import { esc, toast, actionSheet, confirmDialog, openModal } from './components.js';
import { fmtNum } from '../wordcount.js';
import { openImportModal } from './backup.js';

const EMOJIS = ['📕', '📗', '📘', '📙', '📓', '📔', '📒'];

export async function render(main, ctx) {
  const stories = await listStories();
  const settings = await getSettings();

  let html = '';

  // เตือนสำรองข้อมูลถ้าเกิน 7 วันและมีข้อมูลอยู่
  const week = 7 * 24 * 3600 * 1000;
  const needBackup = stories.length > 0 && (!settings.lastBackupAt || Date.now() - settings.lastBackupAt > week) && !settings.backupBannerHiddenAt;
  if (needBackup) {
    html += `<div class="banner" id="backup-banner">
      <span>💾</span><span>ไม่ได้สำรองข้อมูลมาสักพักแล้ว แตะเพื่อสำรองกันงานหาย</span>
      <button class="banner-x" id="banner-x">✕</button>
    </div>`;
  }

  if (!stories.length) {
    html += `
      <div class="empty-state">
        <div class="big">📖</div>
        <p style="margin-bottom:18px">ยังไม่มีนิยายในเครื่องนี้<br>เริ่มเขียนเรื่องแรก หรือกู้คืนจากไฟล์สำรอง</p>
        <button class="btn btn-primary btn-block" id="btn-new-story">+ สร้างเรื่องใหม่</button>
        <div style="height:10px"></div>
        <button class="btn btn-ghost btn-block" id="btn-restore">📂 กู้คืนจากไฟล์สำรอง</button>
      </div>`;
  } else {
    html += `<div class="section-title">นิยายของฉัน</div>`;
    html += stories.map((s, i) => {
      return `
      <div class="card story-card" data-id="${s.id}">
        <div class="story-emoji">${EMOJIS[i % EMOJIS.length]}</div>
        <div class="story-info">
          <div class="story-title">${esc(s.title)}</div>
          <div class="story-meta" data-meta="${s.id}">…</div>
        </div>
        <button class="icon-btn story-menu" data-id="${s.id}">⋯</button>
      </div>`;
    }).join('');
    html += `<button class="btn btn-soft btn-block" id="btn-new-story" style="margin-top:6px">+ สร้างเรื่องใหม่</button>`;
  }

  main.innerHTML = html;

  // โหลด meta (จำนวนตอน/คำ) แบบ async
  for (const s of stories) {
    listChapters(s.id).then((chs) => {
      const total = chs.reduce((sum, c) => sum + (c.wordCount || 0), 0);
      const el = main.querySelector(`[data-meta="${s.id}"]`);
      if (el) el.textContent = `${chs.length} ตอน · ${fmtNum(total)} คำ`;
    });
  }

  const bannerX = main.querySelector('#banner-x');
  if (bannerX) {
    bannerX.onclick = async (e) => {
      e.stopPropagation();
      await saveSettings({ backupBannerHiddenAt: Date.now() });
      main.querySelector('#backup-banner').remove();
    };
    main.querySelector('#backup-banner').onclick = () => {
      // ไปหน้าสำรองข้อมูลของเรื่องล่าสุด หรือเรื่องแรก
      const sid = settings.lastStoryId && stories.some((s) => s.id === settings.lastStoryId) ? settings.lastStoryId : stories[0].id;
      ctx.navigate(`#/s/${sid}/more`);
    };
  }

  const newBtn = main.querySelector('#btn-new-story');
  if (newBtn) newBtn.onclick = () => newStoryModal(ctx);

  const restoreBtn = main.querySelector('#btn-restore');
  if (restoreBtn) restoreBtn.onclick = () => openImportModal(() => render(main, ctx));

  main.querySelectorAll('.story-card').forEach((card) => {
    card.onclick = (e) => {
      if (e.target.closest('.story-menu')) return;
      ctx.navigate(`#/s/${card.dataset.id}/write`);
    };
  });

  main.querySelectorAll('.story-menu').forEach((btn) => {
    btn.onclick = async () => {
      const story = stories.find((s) => s.id === btn.dataset.id);
      const act = await actionSheet([
        { label: 'เปลี่ยนชื่อเรื่อง', icon: '✏️' },
        { label: 'ลบเรื่อง (ย้ายลงถังขยะ)', icon: '🗑️', danger: true },
      ]);
      if (!act) return;
      if (act.label.startsWith('เปลี่ยนชื่อ')) {
        renameModal(story, () => render(main, ctx));
      } else {
        const ok = await confirmDialog(`ลบ "${story.title}" ?\nจะย้ายลงถังขยะ กู้คืนได้ภายใน 30 วัน`, { okText: 'ลบ', danger: true });
        if (ok) {
          await trashItem('stories', story);
          toast('ย้ายลงถังขยะแล้ว');
          render(main, ctx);
        }
      }
    };
  });
}

function newStoryModal(ctx) {
  openModal({
    title: 'สร้างเรื่องใหม่',
    render: (body, close) => {
      body.innerHTML = `
        <div class="field">
          <label>ชื่อเรื่อง</label>
          <input class="input" id="story-name" placeholder="เช่น ดวงดาวกลางพายุ" autofocus>
        </div>
        <button class="btn btn-primary btn-block" id="go">สร้างและเริ่มเขียน</button>`;
      const input = body.querySelector('#story-name');
      setTimeout(() => input.focus(), 250);
      body.querySelector('#go').onclick = async () => {
        const title = input.value.trim() || 'เรื่องใหม่';
        const story = await createStory(title);
        close();
        ctx.navigate(`#/s/${story.id}/write`);
      };
    },
  });
}

function renameModal(story, onDone) {
  openModal({
    title: 'เปลี่ยนชื่อเรื่อง',
    render: (body, close) => {
      body.innerHTML = `
        <div class="field"><input class="input" id="nm" value="${esc(story.title)}"></div>
        <button class="btn btn-primary btn-block" id="ok">บันทึก</button>`;
      body.querySelector('#ok').onclick = async () => {
        story.title = body.querySelector('#nm').value.trim() || story.title;
        await saveStory(story);
        close();
        onDone();
      };
    },
  });
}
