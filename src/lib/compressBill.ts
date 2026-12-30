// Nén ảnh bill ngay trên máy khách trước khi gửi.
// Mục tiêu ~100KB mà số tiền / nội dung chuyển khoản vẫn đọc rõ: cạnh dài tối đa 1100px.
// Chạy được cả trên điện thoại cũ: không có createImageBitmap thì dùng thẻ <img>;
// trình duyệt không xuất được WebP (Safari cũ) thì xuất JPEG; không nén được mà ảnh gốc nhẹ thì gửi ảnh gốc.
const MAX_SIDE = 1100;
const TARGET = 100 * 1024;
const QUALITIES = [0.7, 0.6, 0.5, 0.42];
const LIMIT = 3 * 1024 * 1024;

type Src = { source: CanvasImageSource; width: number; height: number; close: () => void };

function viaImg(file: File): Promise<Src> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
    img.src = url;
  });
}

async function load(file: File): Promise<Src> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file);
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close?.() };
    } catch { /* thử cách khác */ }
  }
  return viaImg(file);
}

function toBlob(canvas: HTMLCanvasElement, type: string, q: number): Promise<Blob | null> {
  return new Promise((res) => {
    try { canvas.toBlob(res, type, q); } catch { res(null); }
  });
}

export async function compressBill(file: File): Promise<File> {
  let src: Src;
  try {
    src = await load(file);
  } catch (e) {
    // không đọc được để nén (vd. định dạng lạ): ảnh gốc nhẹ thì cứ gửi
    if (file.size <= LIMIT && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    throw e;
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(src.width, src.height));
    const w = Math.max(1, Math.round(src.width * scale));
    const h = Math.max(1, Math.round(src.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(src.source, 0, 0, w, h);

    let best: Blob | null = null;
    for (const type of ['image/webp', 'image/jpeg']) {
      for (const q of QUALITIES) {
        const blob = await toBlob(canvas, type, q);
        if (!blob || blob.type !== type) break; // trình duyệt không hỗ trợ định dạng này
        best = blob;
        if (blob.size <= TARGET) break;
      }
      if (best && best.type === type) break;
    }
    if (!best) {
      if (file.size <= LIMIT && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
      throw new Error('encode');
    }
    if (best.size >= file.size && file.size <= LIMIT && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    return new File([best], best.type === 'image/webp' ? 'bill.webp' : 'bill.jpg', { type: best.type });
  } finally {
    src.close();
  }
}