// wordcount.js — นับคำไทย/อังกฤษ/ตัวเลขด้วย Intl.Segmenter
// คำไทยถูกตัดตามพจนานุกรมของ engine, คำอังกฤษและตัวเลขนับเป็นคำละ 1
let segmenter = null;
export const supported = typeof Intl !== 'undefined' && 'Segmenter' in Intl;
if (supported) {
  segmenter = new Intl.Segmenter('th', { granularity: 'word' });
}

export function countWords(text) {
  if (!text) return 0;
  if (segmenter) {
    let n = 0;
    for (const seg of segmenter.segment(text)) {
      if (seg.isWordLike) n++;
    }
    return n;
  }
  // fallback หยาบ ๆ สำหรับ browser เก่ามาก: นับกลุ่มอักขระที่ไม่ใช่ช่องว่าง
  return (text.trim().match(/\S+/g) || []).length;
}

export function countChars(text) {
  if (!text) return 0;
  return text.replace(/\s/g, '').length;
}

export function fmtNum(n) {
  return (n || 0).toLocaleString('th-TH');
}
