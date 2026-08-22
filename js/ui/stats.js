// stats.js — เป้าหมายคำต่อวัน + สถิติการเขียน
import { getDailyStats, dailyDeltas, saveStory, todayKey } from '../store.js';
import { esc, openModal } from './components.js';
import { fmtNum } from '../wordcount.js';

export async function renderStatsCard(host, ctx) {
  const stats = await getDailyStats(ctx.storyId);
  const deltas = dailyDeltas(stats);
  const byDate = new Map(deltas.map((d) => [d.date, d.words]));

  const today = todayKey();
  const todayWords = byDate.get(today) || 0;
  const goal = ctx.story.goalWordsPerDay || 0;
  const pct = goal > 0 ? Math.min(1, todayWords / goal) : 0;

  // 14 วันล่าสุด (รวมวันนี้)
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days.push({ key, label: d.getDate(), words: byDate.get(key) || 0 });
  }
  const maxWords = Math.max(1, ...days.map((d) => d.words));

  // streak: นับวันติดต่อกันที่เขียน (ย้อนจากวันนี้ ยอมให้วันนี้ยังไม่เขียน)
  let streak = 0;
  for (let i = 0; ; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const w = byDate.get(key) || 0;
    if (w > 0) streak++;
    else if (i === 0) continue; // วันนี้ยังไม่เขียนไม่ตัด streak
    else break;
  }

  const totalAll = stats.length ? stats[stats.length - 1].totalWords : 0;
  const circumference = 2 * Math.PI * 40;

  const el = document.createElement('div');
  el.className = 'card';
  el.innerHTML = `
    <div class="stat-row">
      <div class="ring-wrap">
        <svg width="96" height="96" viewBox="0 0 96 96">
          <circle cx="48" cy="48" r="40" fill="none" stroke="var(--bg-sunken)" stroke-width="9"/>
          <circle cx="48" cy="48" r="40" fill="none" stroke="var(--accent)" stroke-width="9"
            stroke-linecap="round" stroke-dasharray="${circumference}"
            stroke-dashoffset="${circumference * (1 - pct)}"/>
        </svg>
        <div class="ring-center">
          <div class="v">${fmtNum(todayWords)}</div>
          <div class="l">คำวันนี้</div>
        </div>
      </div>
      <div style="flex:1">
        <div style="font-weight:700;margin-bottom:2px">เป้าหมายรายวัน</div>
        <div style="font-size:13px;color:var(--text-2)">
          ${goal > 0 ? `${fmtNum(todayWords)} / ${fmtNum(goal)} คำ ${pct >= 1 ? '· ถึงเป้าแล้ว 🎉' : ''}` : 'ยังไม่ได้ตั้งเป้า'}
        </div>
        <button class="btn btn-soft btn-sm" id="btn-goal" style="margin-top:8px">${goal > 0 ? 'แก้เป้าหมาย' : 'ตั้งเป้าหมาย'}</button>
      </div>
    </div>
    <div class="bars">
      ${days.map((d) => `
        <div class="bar-col">
          <div class="bar ${d.words ? '' : 'empty'}" style="height:${Math.max(3, (d.words / maxWords) * 78)}px" title="${d.key}: ${fmtNum(d.words)} คำ"></div>
          <div class="bar-lbl">${d.label}</div>
        </div>`).join('')}
    </div>
    <div class="stat-nums">
      <div class="stat-box"><div class="v">${fmtNum(totalAll)}</div><div class="l">คำทั้งเรื่อง</div></div>
      <div class="stat-box"><div class="v">${streak}</div><div class="l">วันเขียนต่อเนื่อง</div></div>
      <div class="stat-box"><div class="v">${fmtNum(Math.round(deltas.filter((d) => d.words > 0).reduce((s, d) => s + d.words, 0) / Math.max(1, deltas.filter((d) => d.words > 0).length)))}</div><div class="l">เฉลี่ย/วันที่เขียน</div></div>
    </div>`;
  host.appendChild(el);

  el.querySelector('#btn-goal').onclick = () => {
    openModal({
      title: 'เป้าหมายคำต่อวัน',
      render: (body, close) => {
        body.innerHTML = `
          <div class="field"><label>จำนวนคำต่อวัน (0 = ไม่ตั้งเป้า)</label>
            <input class="input" id="g-num" type="number" inputmode="numeric" value="${goal || ''}" placeholder="เช่น 1000"></div>
          <button class="btn btn-primary btn-block" id="g-save">บันทึก</button>`;
        body.querySelector('#g-save').onclick = async () => {
          ctx.story.goalWordsPerDay = Math.max(0, parseInt(body.querySelector('#g-num').value, 10) || 0);
          await saveStory(ctx.story);
          close();
          host.innerHTML = '';
          renderStatsCard(host, ctx);
        };
      },
    });
  };
}
