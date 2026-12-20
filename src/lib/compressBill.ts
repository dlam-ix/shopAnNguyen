// Nén ảnh bill ngay trên máy khách trước khi gửi.
// Mục tiêu ~100KB (nhẹ cỡ ảnh Gundam) mà số tiền / nội dung chuyển khoản vẫn đọc rõ:
// cạnh dài tối đa 1100px, WebP; nếu còn nặng thì hạ chất lượng dần.
const MAX_SIDE = 1100;
const TARGET = 100 * 1024;
const QUALITIES = [0.7, 0.6, 0.5, 0.42];

export async function compressBill(file: File): Promise<File> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();

  let best: Blob | null = null;
  for (const q of QUALITIES) {
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/webp', q));
    if (!blob) break;
    best = blob;
    if (blob.size <= TARGET) break;
  }
  if (!best || (best.size >= file.size && file.size <= 3 * 1024 * 1024)) return file;
  return new File([best], 'bill.webp', { type: 'image/webp' });
}
