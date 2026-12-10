import type { CSSProperties } from 'react';

// Tạo bộ định dạng một lần rồi dùng lại (tạo mới mỗi lần gọi rất chậm khi có hàng chục thẻ sản phẩm)
const nf = new Intl.NumberFormat('vi-VN');
export const money = (n: number) => nf.format(n) + 'đ';

// Bỏ dấu + chữ thường, để tìm "ao" ra được "áo"
export const norm = (s: string) =>
  s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Thời điểm hiển thị luôn tính theo giờ Việt Nam
const tf = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const timeCache = new Map<string, string>();
export function fmtTime(iso: string): string {
  const hit = timeCache.get(iso);
  if (hit !== undefined) return hit;
  const d = new Date(iso);
  let out = '';
  if (!Number.isNaN(d.getTime())) {
    const parts = tf.formatToParts(d);
    const g = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
    out = `${g('hour')}:${g('minute')} ${g('day')}/${g('month')}/${g('year')}`;
  }
  timeCache.set(iso, out);
  return out;
}

// Mỗi tag một sắc (hue) cố định theo tên; độ sáng/độ đậm do CSS lo để chữ luôn dễ đọc ở cả giao diện sáng và tối.
const HUES = [0, 22, 42, 85, 140, 165, 190, 210, 235, 265, 290, 330];
export function tagStyle(name: string): CSSProperties {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = HUES[h % HUES.length];
  return { '--h': hue, '--c': `hsl(${hue} 70% 42%)` } as CSSProperties;
}