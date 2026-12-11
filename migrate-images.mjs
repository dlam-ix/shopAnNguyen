// Chuyển ảnh sản phẩm từ project Supabase CŨ sang project MỚI và sửa image_url trong DB.
// Chạy trong thư mục gunpla-hub (đã có node_modules):
//
//   PowerShell:
//     $env:SERVICE_ROLE_KEY="<service_role key của project MỚI>"
//     node migrate-images.mjs --dry     # chạy thử, không ghi gì
//     node migrate-images.mjs           # chạy thật
//
// Có thể chạy lại nhiều lần: ảnh nào đã chuyển xong sẽ được bỏ qua.
// KHÔNG commit service_role key và không đặt nó trong biến NEXT_PUBLIC_*.

import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

const OLD_HOST = 'https://bkabxigniekbsnuxynux.supabase.co';
const BUCKET = 'product-images';
const DRY = process.argv.includes('--dry');

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const NEW_HOST = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
const KEY = process.env.SERVICE_ROLE_KEY;
if (!NEW_HOST || !KEY) {
  console.error('Thiếu NEXT_PUBLIC_SUPABASE_URL trong .env.local hoặc biến SERVICE_ROLE_KEY.');
  process.exit(1);
}
if (NEW_HOST === OLD_HOST) {
  console.error('.env.local vẫn đang trỏ về project cũ.');
  process.exit(1);
}

const sb = createClient(NEW_HOST, KEY, { auth: { persistSession: false } });

// 1) Bảo đảm bucket tồn tại ở project mới
if (!DRY) {
  const { data: buckets } = await sb.storage.listBuckets();
  if (!buckets?.some((b) => b.name === BUCKET)) {
    const { error } = await sb.storage.createBucket(BUCKET, {
      public: true,
      fileSizeLimit: 5 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    });
    if (error) throw error;
    console.log('Đã tạo bucket', BUCKET);
  }
}

// 2) Gom mọi image_url còn trỏ về host cũ (products + product_images)
const targets = [];
for (const table of ['products', 'product_images']) {
  const { data, error } = await sb.from(table).select('id,image_url').like('image_url', `${OLD_HOST}%`);
  if (error) throw error;
  for (const r of data) targets.push({ table, id: r.id, url: r.image_url });
}
console.log(`Cần chuyển ${targets.length} dòng (${new Set(targets.map((t) => t.url)).size} ảnh khác nhau).`);

// 3) Tải từ project cũ -> upload sang project mới (cùng đường dẫn) -> sửa URL
const prefix = `${OLD_HOST}/storage/v1/object/public/${BUCKET}/`;
const copied = new Map(); // url cũ -> url mới
const failed = [];
let done = 0;

async function copyOne(url) {
  if (copied.has(url)) return copied.get(url);
  const path = decodeURIComponent(url.slice(prefix.length));
  const newUrl = `${NEW_HOST}/storage/v1/object/public/${BUCKET}/${path}`;
  if (DRY) { copied.set(url, newUrl); return newUrl; }

  const res = await fetch(url);
  if (!res.ok) throw new Error(`tải ảnh cũ lỗi HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const { error } = await sb.storage.from(BUCKET).upload(path, buf, {
    upsert: true,
    cacheControl: '31536000',
    contentType: res.headers.get('content-type') || 'image/webp',
  });
  if (error) throw error;
  copied.set(url, newUrl);
  return newUrl;
}

const queue = [...targets];
async function worker() {
  while (queue.length) {
    const t = queue.pop();
    try {
      const newUrl = await copyOne(t.url);
      if (!DRY) {
        const { error } = await sb.from(t.table).update({ image_url: newUrl }).eq('id', t.id);
        if (error) throw error;
      }
    } catch (e) {
      failed.push({ ...t, reason: e.message ?? String(e) });
    }
    if (++done % 25 === 0) console.log(`  ${done}/${targets.length}`);
  }
}
await Promise.all(Array.from({ length: 5 }, worker));

console.log(DRY ? '\n[DRY RUN] không ghi gì.' : '\nHoàn tất.');
console.log(`Thành công: ${targets.length - failed.length} | Lỗi: ${failed.length}`);
if (failed.length) {
  console.log('Ví dụ lỗi:', failed.slice(0, 3));
  console.log('Nếu lỗi là HTTP 402/403/429: project cũ đang bị khóa vì vượt quota, xem hướng dẫn phía dưới.');
}