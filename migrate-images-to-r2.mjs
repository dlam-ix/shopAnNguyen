// Chuyển ảnh sản phẩm từ Supabase Storage sang Cloudflare R2 (R2 không tính phí băng thông tải ảnh).
// Mỗi ảnh: tải từ Supabase → thu nhỏ tối đa 800px (WebP nếu nhẹ hơn rõ rệt) → đưa lên R2 →
// kiểm tra ảnh mở được công khai → đổi link trong bảng products (và order_items) → (tùy chọn) xóa ảnh cũ.
//
// Cài một lần:  npm i -D sharp @aws-sdk/client-s3
// Xem trước:    node --env-file=.env.local migrate-images-to-r2.mjs --dry
// Chuyển thật:  node --env-file=.env.local migrate-images-to-r2.mjs
// Chuyển xong xóa ảnh cũ trên Supabase (chỉ làm khi đã kiểm tra web hiện ảnh đúng):
//               node --env-file=.env.local migrate-images-to-r2.mjs --delete-old
//
// Cần trong .env.local: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL
// Chạy lại nhiều lần được: ảnh đã chuyển sang R2 sẽ được bỏ qua.
import { createClient } from '@supabase/supabase-js';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';

const NEED = [
  'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY',
  'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_URL',
];
const missing = NEED.filter((k) => !process.env[k]);
if (missing.length) {
  console.error('Thiếu trong .env.local:', missing.join(', '));
  process.exit(1);
}

const DRY = process.argv.includes('--dry');
const DELETE_OLD = process.argv.includes('--delete-old');
const SB_BUCKET = 'product-images';
const MAX_SIDE = 800;
const CACHE = 'public, max-age=31536000, immutable';
const base = process.env.R2_PUBLIC_URL.replace(/\/+$/, '');

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const s3 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY },
});

const marker = `/${SB_BUCKET}/`;
const pathOf = (url) => {
  const i = url.indexOf(marker);
  return i < 0 ? null : decodeURIComponent(url.slice(i + marker.length).split('?')[0]);
};

const { data: products, error } = await sb.from('products').select('id,name,image_url').not('image_url', 'is', null);
if (error) throw error;

const onR2 = products.filter((p) => p.image_url.startsWith(base + '/')).length;
const todo = products.filter((p) => !p.image_url.startsWith(base + '/') && pathOf(p.image_url));
console.log(`Sản phẩm có ảnh: ${products.length} | đã ở R2: ${onR2} | cần chuyển: ${todo.length}`);
if (DRY || !todo.length) process.exit(0);

let moved = 0;
let saved = 0;
for (const [i, p] of todo.entries()) {
  const tag = `[${i + 1}/${todo.length}] ${p.name}`;
  const oldUrl = p.image_url;
  const oldPath = pathOf(oldUrl);
  let key = null;
  try {
    const dl = await sb.storage.from(SB_BUCKET).download(oldPath);
    if (dl.error) throw dl.error;
    const input = Buffer.from(await dl.data.arrayBuffer());
    const out = await sharp(input)
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 72 })
      .toBuffer();
    const smaller = out.length < input.length * 0.9;
    const body = smaller ? out : input;
    const ext = smaller ? 'webp' : (oldPath.split('.').pop() || 'jpg').toLowerCase();
    const type = smaller ? 'image/webp' : dl.data.type || `image/${ext === 'jpg' ? 'jpeg' : ext}`;

    key = `products/${randomUUID()}.${ext}`;
    await s3.send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key, Body: body, ContentType: type, CacheControl: CACHE }));
    const newUrl = `${base}/${key}`;

    // Chắc chắn ảnh mở được công khai rồi mới đổi link, tránh làm web mất ảnh
    const head = await fetch(newUrl, { method: 'HEAD' }).catch(() => null);
    if (!head || !head.ok) {
      await s3.send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }));
      key = null;
      const msg = `Ảnh đã lên R2 nhưng không mở được công khai (${head ? head.status : 'không kết nối được'}) tại ${newUrl}`;
      if (!moved) {
        console.error(`${tag}: ${msg}\nHãy kiểm tra R2_PUBLIC_URL và bật truy cập công khai (Public access) cho bucket, rồi chạy lại.`);
        process.exit(1);
      }
      throw new Error(msg);
    }

    const upd = await sb.from('products').update({ image_url: newUrl }).eq('id', p.id);
    if (upd.error) throw upd.error;
    key = null;
    // Đơn hàng cũ lưu bản sao link ảnh, đổi theo để không bị mất ảnh
    await sb.from('order_items').update({ image_url: newUrl }).eq('image_url', oldUrl);
    if (DELETE_OLD) await sb.storage.from(SB_BUCKET).remove([oldPath]);

    moved += 1;
    saved += input.length - body.length;
    console.log(`${tag}: ${(input.length / 1024).toFixed(0)} KB -> ${(body.length / 1024).toFixed(0)} KB`);
  } catch (e) {
    if (key) await s3.send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key })).catch(() => {});
    console.error(`${tag}: LỖI`, e?.message ?? e);
  }
}
console.log(`Xong. Đã chuyển ${moved}/${todo.length} ảnh, nhẹ hơn khoảng ${(saved / 1048576).toFixed(1)} MB.${DELETE_OLD ? ' Đã xóa ảnh cũ trên Supabase.' : ' Ảnh cũ trên Supabase vẫn được giữ (thêm --delete-old để xóa sau khi kiểm tra).'}`);
