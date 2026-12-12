// Xóa ảnh cũ trên Supabase Storage mà web KHÔNG còn dùng (sau khi đã chuyển sang R2).
// An toàn: ảnh nào còn được bảng products hoặc product_images trỏ tới thì GIỮ LẠI.
//
//   Xem trước (không xóa gì):  node --env-file=.env.local delete-old-supabase-images.mjs
//   Xóa thật:                  node --env-file=.env.local delete-old-supabase-images.mjs --yes
//
// Cần trong .env.local: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (Secret key sb_secret_...)
import { createClient } from '@supabase/supabase-js';

const BUCKET = 'product-images';
const YES = process.argv.includes('--yes');
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env.local.');
  process.exit(1);
}
if (/^sb_publishable_/.test(key)) {
  console.error('SUPABASE_SERVICE_ROLE_KEY phải là Secret key (sb_secret_...), không phải Publishable key.');
  process.exit(1);
}
const sb = createClient(url, key, { auth: { persistSession: false } });

// 1) Những đường dẫn ảnh còn được dùng trong database
const marker = `/${BUCKET}/`;
const inUse = new Set();
for (const table of ['products', 'product_images']) {
  const { data, error } = await sb.from(table).select('image_url').not('image_url', 'is', null);
  if (error) {
    console.error(`Không đọc được bảng ${table}: ${error.message}\nDừng lại để không xóa nhầm.`);
    process.exit(1);
  }
  for (const r of data) {
    const i = r.image_url.indexOf(marker);
    if (i >= 0 && r.image_url.includes('/storage/v1/')) inUse.add(decodeURIComponent(r.image_url.slice(i + marker.length).split('?')[0]));
  }
}

// 2) Tất cả file đang có trong thư mục products/ của kho
const files = [];
for (let offset = 0; ; offset += 1000) {
  const { data, error } = await sb.storage.from(BUCKET).list('products', { limit: 1000, offset });
  if (error) {
    console.error('Không liệt kê được file trong kho:', error.message);
    process.exit(1);
  }
  for (const f of data) if (f.id) files.push({ path: `products/${f.name}`, size: f.metadata?.size ?? 0 });
  if (data.length < 1000) break;
}

const unused = files.filter((f) => !inUse.has(f.path));
const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
console.log(`Trong kho Supabase: ${files.length} file | web còn dùng: ${files.length - unused.length} | không dùng: ${unused.length} (${mb(unused.reduce((s, f) => s + f.size, 0))})`);

if (!unused.length) process.exit(0);
if (!YES) {
  console.log('\nChưa xóa gì. Muốn xóa thật, thêm --yes vào cuối lệnh.');
  process.exit(0);
}

let removed = 0;
for (let i = 0; i < unused.length; i += 100) {
  const batch = unused.slice(i, i + 100).map((f) => f.path);
  const { error } = await sb.storage.from(BUCKET).remove(batch);
  if (error) console.error('Lỗi khi xóa một nhóm:', error.message);
  else removed += batch.length;
}
console.log(`Đã xóa ${removed}/${unused.length} file ảnh cũ.`);
