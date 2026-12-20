// Chỉ dùng ở phía server (API route, script). Không import file này trong component 'use client'.
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

function cfg() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  const base = process.env.R2_PUBLIC_URL;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !base) {
    throw new Error(
      'Thiếu cấu hình R2 trong .env.local (cần R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL).',
    );
  }
  return { accountId, accessKeyId, secretAccessKey, bucket, base: base.replace(/\/+$/, '') };
}

let client: S3Client | null = null;
function s3() {
  if (!client) {
    const c = cfg();
    client = new S3Client({
      region: 'auto',
      endpoint: `https://${c.accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    });
  }
  return client;
}

// Ảnh có tên duy nhất (UUID) nên cho trình duyệt và CDN nhớ 1 năm
const CACHE = 'public, max-age=31536000, immutable';

export async function putObject(key: string, body: Buffer, contentType: string) {
  await s3().send(
    new PutObjectCommand({ Bucket: cfg().bucket, Key: key, Body: body, ContentType: contentType, CacheControl: CACHE }),
  );
}

export async function deleteObject(key: string) {
  await s3().send(new DeleteObjectCommand({ Bucket: cfg().bucket, Key: key }));
}

export function publicUrl(key: string) {
  return `${cfg().base}/${key}`;
}

// Chỉ nhận link thuộc kho ảnh của shop (tránh bị lợi dụng để xóa file khác)
export function keyFromUrl(url: string): string | null {
  const { base } = cfg();
  if (!url.startsWith(base + '/')) return null;
  const key = decodeURIComponent(url.slice(base.length + 1).split('?')[0]);
  return (key.startsWith('products/') || key.startsWith('bills/')) && !key.includes('..') ? key : null;
}