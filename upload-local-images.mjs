// Upload ảnh gốc từ máy lên project Supabase MỚI và gắn vào sản phẩm theo TÊN FILE.
//
// Chuẩn bị:
//   1. Tạo thư mục "anh" ở thư mục gốc project, bỏ ảnh vào (jpg/png/webp).
//   2. Đặt tên file giống tên sản phẩm, ví dụ:  HG Daisyorge Alter.webp
//      (không phân biệt hoa thường, dấu, khoảng trắng hay dấu gạch)
//
// Chạy (PowerShell, trong thư mục gốc project):
//   $env:SERVICE_ROLE_KEY="sb_secret_... của project MỚI"
//   node upload-local-images.mjs --dry        # xem trước, không ghi gì
//   node upload-local-images.mjs              # chạy thật
//   node upload-local-images.mjs ./thu-muc-khac
//
// Mặc định chỉ xử lý sản phẩm có image_url còn trỏ về project cũ.
// Thêm --all nếu muốn ghi đè ảnh của mọi sản phẩm khớp tên.
// KHÔNG commit key secret và không để nó trong .env.local.

import { createClient } from '@supabase/supabase-js';
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join, basename } from 'node:path';
import { randomUUID } from 'node:crypto';

const OLD_HOST = 'bkabxigniekbsnuxynux.supabase.co';
const BUCKET = 'product-images';
const DRY = process.argv.includes('--dry');
const ALL = process.argv.includes('--all');
const DIR = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? './anh';

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
const KEY = process.env.SERVICE_ROLE_KEY;
if (!URL_ || !KEY) {
  console.error('Thiếu NEXT_PUBLIC_SUPABASE_URL trong .env.local hoặc biến SERVICE_ROLE_KEY.');
  process.exit(1);
}
if (URL_.includes(OLD_HOST)) {
  console.error('.env.local vẫn đang trỏ về project cũ.');
  process.exit(1);
}

const sb = createClient(URL_, KEY, { auth: { persistSession: false } });

const norm = (s) =>
  s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();

// Nén về tối đa 1000px WebP nếu có thư viện sharp (đi kèm Next.js), không có thì upload ảnh gốc
let sharp = null;
try { sharp = (await import('sharp')).default; } catch { /* bỏ qua */ }

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

// 1) Đọc file ảnh trong thư mục
let files;
try {
  files = readdirSync(DIR).filter((f) => MIME[extname(f).toLowerCase()]);
} catch {
  console.error(`Không đọc được thư mục "${DIR}". Hãy tạo thư mục và bỏ ảnh vào.`);
  process.exit(1);
}
console.log(`Tìm thấy ${files.length} ảnh trong "${DIR}". Nén ảnh: ${sharp ? 'có (sharp)' : 'không'}.`);

// 2) Lấy sản phẩm từ project mới
const { data: products, error } = await sb.from('products').select('id,name,image_url');
if (error) throw error;
const byName = new Map();
for (const p of products) {
  const k = norm(p.name);
  if (!byName.has(k)) byName.set(k, []);
  byName.get(k).push(p);
}

// 3) Ghép file với sản phẩm
const jobs = [];
const noProduct = [];
const skipped = [];
for (const f of files) {
  const key = norm(basename(f, extname(f)));
  const matches = byName.get(key);
  if (!matches) { noProduct.push(f); continue; }
  for (const p of matches) {
    const needs = ALL || !p.image_url || p.image_url.includes(OLD_HOST);
    if (needs) jobs.push({ file: f, product: p });
    else skipped.push(p.name);
  }
}
const matchedIds = new Set(jobs.map((j) => j.product.id).concat([...byName.values()].flat().filter((p) => skipped.includes(p.name)).map((p) => p.id)));
const noImage = products.filter((p) => !matchedIds.has(p.id) && (!p.image_url || p.image_url.includes(OLD_HOST)));

console.log(`Sẽ upload: ${jobs.length} | Bỏ qua (đã có ảnh mới): ${skipped.length}`);
console.log(`File không khớp sản phẩm nào: ${noProduct.length}`);
if (noProduct.length) console.log('  ví dụ:', noProduct.slice(0, 5));
console.log(`Sản phẩm vẫn chưa có ảnh mới: ${noImage.length}`);
if (noImage.length) console.log('  ví dụ:', noImage.slice(0, 5).map((p) => p.name));
if (DRY) { console.log('\n[DRY RUN] không ghi gì.'); process.exit(0); }

// 4) Bảo đảm bucket tồn tại
const { data: buckets } = await sb.storage.listBuckets();
if (!buckets?.some((b) => b.name === BUCKET)) {
  const { error: e } = await sb.storage.createBucket(BUCKET, {
    public: true, fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
  });
  if (e) throw e;
  console.log('Đã tạo bucket', BUCKET);
}

// 5) Upload và cập nhật image_url
const failed = [];
let done = 0;
const queue = [...jobs];
async function worker() {
  while (queue.length) {
    const { file, product } = queue.pop();
    try {
      const ext = extname(file).toLowerCase();
      let buf = readFileSync(join(DIR, file));
      let outExt = ext, mime = MIME[ext];
      if (sharp) {
        const out = await sharp(buf).rotate().resize({ width: 1000, height: 1000, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 85 }).toBuffer();
        if (out.length < buf.length) { buf = out; outExt = '.webp'; mime = 'image/webp'; }
      }
      const path = `products/${randomUUID()}${outExt === '.jpeg' ? '.jpg' : outExt}`;
      const { error: up } = await sb.storage.from(BUCKET).upload(path, buf, {
        upsert: false, cacheControl: '31536000', contentType: mime,
      });
      if (up) throw up;
      const publicUrl = `${URL_}/storage/v1/object/public/${BUCKET}/${path}`;
      const { error: db } = await sb.from('products').update({ image_url: publicUrl }).eq('id', product.id);
      if (db) throw db;
    } catch (e) {
      failed.push({ file, product: product.name, reason: e.message ?? String(e) });
    }
    if (++done % 25 === 0) console.log(`  ${done}/${jobs.length}`);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));

console.log(`\nHoàn tất. Thành công: ${jobs.length - failed.length} | Lỗi: ${failed.length}`);
if (failed.length) console.log('Ví dụ lỗi:', failed.slice(0, 3));