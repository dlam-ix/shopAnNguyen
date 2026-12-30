import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { deleteObject, keyFromUrl, publicUrl, putObject } from '@/lib/r2';

export const runtime = 'nodejs';

const MAX_BYTES = 3 * 1024 * 1024;
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// Khách báo "đã chuyển khoản" (kèm ảnh bill nếu có). Đơn chuyển từ "Chưa báo ck" sang "Khách báo đã ck".
export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) return NextResponse.json({ error: 'Thiếu cấu hình Supabase.' }, { status: 500 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Dữ liệu không hợp lệ.' }, { status: 400 });
  }
  const code = String(form.get('code') || '').trim();
  const file = form.get('file');
  if (!/^LO[A-Z0-9]{5}$/.test(code)) return NextResponse.json({ error: 'Mã đơn không hợp lệ.' }, { status: 400 });

  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: order, error: e1 } = await admin.from('orders').select('id,status,bill_url').eq('code', code).maybeSingle();
  if (e1) return NextResponse.json({ error: e1.message }, { status: 400 });
  if (!order) return NextResponse.json({ error: 'Không tìm thấy đơn.' }, { status: 404 });
  // Đơn shop đã xử lý (đã cọc, hoàn tất, hủy...) thì khách không đổi được nữa
  if (order.status !== 'new' && order.status !== 'reported') {
    return NextResponse.json({ error: 'Đơn này shop đã xử lý rồi.' }, { status: 409 });
  }

  const patch: Record<string, unknown> = { status: 'reported', reported_at: new Date().toISOString(), updated_at: new Date().toISOString() };

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: 'Bạn cần chọn ảnh bill trước khi gửi.' }, { status: 400 });
  }
  {
    // máy Android đôi khi gửi file không có loại: đoán theo 4 byte đầu
    let mime = file.type;
    if (!TYPES[mime]) {
      const h = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      if (h[0] === 0xff && h[1] === 0xd8) mime = 'image/jpeg';
      else if (h[0] === 0x89 && h[1] === 0x50) mime = 'image/png';
      else if (h[0] === 0x52 && h[1] === 0x49 && h[8] === 0x57) mime = 'image/webp';
    }
    const ext = TYPES[mime];
    if (!ext) return NextResponse.json({ error: 'Chỉ nhận ảnh JPG, PNG hoặc WebP.' }, { status: 400 });
    if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Ảnh tối đa 3MB.' }, { status: 413 });
    try {
      const key = `bills/${code}-${crypto.randomUUID()}.${ext}`;
      await putObject(key, Buffer.from(await file.arrayBuffer()), mime);
      patch.bill_url = publicUrl(key);
      patch.bill_size = file.size;
      // gửi lại bill mới thì xóa bill cũ cho đỡ rác
      const oldKey = order.bill_url ? keyFromUrl(order.bill_url) : null;
      if (oldKey) deleteObject(oldKey).catch(() => {});
    } catch (e) {
      console.error('BILL UPLOAD ERROR:', e);
      return NextResponse.json({ error: 'Không tải được ảnh bill lên. Bạn thử lại hoặc gửi bill qua Messenger nhé.' }, { status: 502 });
    }
  }

  const { error } = await admin.from('orders').update(patch).eq('id', order.id);
  if (error) {
    return NextResponse.json(
      { error: /bill_url|reported_at|bill_size/.test(error.message) ? 'Chưa chạy file SQL nâng cấp bảng orders (orders-upgrade.sql / bill-size.sql) trong Supabase.' : error.message },
      { status: 400 },
    );
  }
  return NextResponse.json({ ok: true, bill_url: patch.bill_url ?? order.bill_url ?? null });
}