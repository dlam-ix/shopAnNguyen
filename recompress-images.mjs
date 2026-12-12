// Nén nhỏ lại TOÀN BỘ ảnh sản phẩm đang có trong Supabase Storage để giảm Cached Egress.
// Mỗi ảnh được thu nhỏ còn tối đa 800px, lưu WebP chất lượng 72, upload thành file MỚI (-s.webp)
// rồi sửa image_url trong DB. Dùng đường dẫn mới vì ảnh cũ đã cache 1 năm, ghi đè sẽ không có tác dụng.
//
// Chạy trong thư mục gốc dự án (có .env.local và node_modules):
//   npm i -D sharp
//   PowerShell:
//     $env:SERVICE_ROLE_KEY="<service_role key>"
//     node recompress-images.mjs --dry          # chạy thử, chỉ báo tiết kiệm được bao nhiêu
//     node recompress-images.mjs                # chạy thật (giữ file cũ)
//     node recompress-images.mjs --delete-old   # chạy thật và xoá file cũ sau khi đổi link
//
// Chạy lại nhiều lần được: ảnh đã nén (đuôi -s.webp) sẽ bị bỏ qua.
// KHÔNG commit service_role key.

import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { readFileSync } from 'node:fs';

const BUCKET = 'product-images';
const MAX_SIDE = 800;
const QUALITY = 72;
const DRY = process.argv.includes('--dry');
const DELETE_OLD = process.argv.includes('--delete-old');

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const HOST = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
const KEY = process.env.SERVICE_ROLE_KEY;
if (!HOST || !KEY) {
  console.error('Thiếu NEXT_PUBLIC_SUPABASE_URL trong .env.local hoặc biến SERVICE_ROLE_KEY.');
  process.exit(1);
}
const sb = createClient(HOST, KEY, { auth: { persistSession: false } });
const prefix = `${HOST}/storage/v1/object/public/${BUCKET}/`;

// 1) Gom ảnh cần nén
const rows = [];
for (const table of ['products', 'product_images']) {
  const { data, error } = await sb.from(table).select('id,image_url').like('image_url', `${prefix}%`);
  if (error) {
    if (table === 'product_images') continue; // bảng này có thể không tồn tại
    throw error;
  }
  for (const r of data) if (r.image_url && !/-s\.webp(\?|$)/.test(r.image_url)) rows.push({ table, id: r.id, url: r.image_url });
}
const urls = [...new Set(rows.map((r) => r.url))];
console.log(`Có ${urls.length} ảnh cần nén (${rows.length} dòng trong DB).`);

// 2) Nén từng ảnh
const result = new Map(); // url cũ -> url mới
const failed = [];
let before = 0, after = 0, done = 0;

async function one(url) {
  const path = decodeURIComponent(url.slice(prefix.length).split('?')[0]);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`tải ảnh lỗi HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const out = await sharp(buf)
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: QUALITY })
    .toBuffer();
  if (out.length >= buf.length * 0.9) { result.set(url, null); return; } // không nhẹ hơn đáng kể
  before += buf.length; after += out.length;
  const newPath = path.replace(/\.[^./]+$/, '') + '-s.webp';
  const newUrl = prefix + newPath.split('/').map(encodeURIComponent).join('/');
  if (!DRY) {
    const { error } = await sb.storage.from(BUCKET).upload(newPath, out, {
      upsert: true, cacheControl: '31536000', contentType: 'image/webp',
    });
    if (error) throw error;
  }
  result.set(url, { newUrl, oldPath: path });
}

const queue = [...urls];
async function worker() {
  while (queue.length) {
    const u = queue.pop();
    try { await one(u); } catch (e) { failed.push({ url: u, reason: e.message ?? String(e) }); }
    if (++done % 25 === 0) console.log(`  ${done}/${urls.length}`);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));

// 3) Sửa link trong DB
let updated = 0;
if (!DRY) {
  for (const r of rows) {
    const m = result.get(r.url);
    if (!m) continue;
    const { error } = await sb.from(r.table).update({ image_url: m.newUrl }).eq('id', r.id);
    if (error) failed.push({ url: r.url, reason: error.message }); else updated++;
  }
  // 4) Xoá file cũ (chỉ khi không còn lỗi)
  if (DELETE_OLD && !failed.length) {
    const olds = [...result.values()].filter(Boolean).map((m) => m.oldPath);
    for (let i = 0; i < olds.length; i += 100) await sb.storage.from(BUCKET).remove(olds.slice(i, i + 100));
    console.log(`Đã xoá ${olds.length} file cũ.`);
  }
}

const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
console.log(DRY ? '\n[DRY RUN] không ghi gì.' : `\nĐã sửa ${updated} dòng trong DB.`);
console.log(`Dung lượng ảnh: ${mb(before)} -> ${mb(after)} (giảm ${before ? Math.round((1 - after / before) * 100) : 0}%)`);
console.log(`Bỏ qua (đã đủ nhẹ): ${[...result.values()].filter((v) => !v).length} | Lỗi: ${failed.length}`);
if (failed.length) console.log('Ví dụ lỗi:', failed.slice(0, 3));
