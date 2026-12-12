import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin';
import { deleteObject, keyFromUrl, publicUrl, putObject } from '@/lib/r2';

export const runtime = 'nodejs';

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });

  let file: unknown;
  try {
    file = (await request.formData()).get('file');
  } catch {
    return NextResponse.json({ error: 'Dữ liệu tải lên không hợp lệ.' }, { status: 400 });
  }
  if (!(file instanceof File)) return NextResponse.json({ error: 'Thiếu file ảnh.' }, { status: 400 });
  const ext = TYPES[file.type];
  if (!ext) return NextResponse.json({ error: 'Chỉ nhận ảnh JPG, PNG hoặc WebP.' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Ảnh tối đa 5MB.' }, { status: 413 });

  try {
    const key = `products/${crypto.randomUUID()}.${ext}`;
    await putObject(key, Buffer.from(await file.arrayBuffer()), file.type);
    return NextResponse.json({ url: publicUrl(key), key }, { status: 201 });
  } catch (e) {
    console.error('R2 UPLOAD ERROR:', e);
    const msg = e instanceof Error && e.message.startsWith('Thiếu cấu hình R2') ? e.message : 'Không tải được ảnh lên kho ảnh R2. Kiểm tra cấu hình R2 trong .env.local.';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });

  const body = await request.json().catch(() => null);
  try {
    const key = typeof body?.url === 'string' ? keyFromUrl(body.url) : null;
    if (!key) return NextResponse.json({ error: 'Link ảnh không thuộc kho ảnh của shop.' }, { status: 400 });
    await deleteObject(key);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('R2 DELETE ERROR:', e);
    return NextResponse.json({ error: 'Không xóa được ảnh trên R2.' }, { status: 502 });
  }
}
