import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

// Ghi lại đơn khách đặt (gọi từ trang thanh toán). Dùng service role key nên chỉ chạy trên server.
export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) return NextResponse.json({ error: 'Thiếu cấu hình Supabase.' }, { status: 500 });

  const body = await request.json().catch(() => null);
  const code = String(body?.code || '').trim();
  const plan = body?.plan === 'full' ? 'full' : 'half';
  const total = Math.round(Number(body?.total));
  const rawItems: unknown[] = Array.isArray(body?.items) ? body.items.slice(0, 100) : [];
  const items = rawItems
    .map((i) => {
      const o = i as { name?: unknown; price?: unknown; qty?: unknown; image?: unknown; slug?: unknown };
      const image = typeof o.image === 'string' && /^https?:\/\//.test(o.image) ? o.image.slice(0, 500) : '';
      const slug = typeof o.slug === 'string' ? o.slug.slice(0, 200) : '';
      // image/slug giúp admin biết khách đặt đúng mẫu nào khi có nhiều mẫu trùng tên
      return { name: String(o.name || '').slice(0, 200), price: Math.round(Number(o.price)) || 0, qty: Math.max(1, Math.round(Number(o.qty)) || 1), image, slug };
    })
    .filter((i) => i.name);

  if (!/^LO[A-Z0-9]{5}$/.test(code) || !items.length || !Number.isFinite(total) || total <= 0 || total > 1e10) {
    return NextResponse.json({ error: 'Đơn không hợp lệ.' }, { status: 400 });
  }

  // Nếu khách đã đăng nhập thì lưu kèm tên/email
  let customer_name: string | null = null;
  let customer_email: string | null = null;
  let customer_facebook: string | null = null;
  const header = request.headers.get('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
  if (token && anon) {
    const { data } = await createClient(url, anon, { auth: { persistSession: false } }).auth.getUser(token);
    if (data.user) {
      customer_email = data.user.email ?? null;
      const fb = data.user.user_metadata?.facebook;
      customer_facebook = typeof fb === 'string' && /^https?:\/\//.test(fb) ? fb.slice(0, 300) : null;
      customer_name = ((data.user.user_metadata?.full_name || data.user.user_metadata?.name || '') as string).trim() || null;
    }
  }

  const admin = createClient(url, service, { auth: { persistSession: false } });
  const row: Record<string, unknown> = { code, plan, total, items, updated_at: new Date().toISOString() };
  if (customer_email) { row.customer_email = customer_email; row.customer_name = customer_name; }
  // upsert theo mã đơn: khách đổi cách thanh toán thì cập nhật, không đụng tới trạng thái admin đã đặt
  if (customer_facebook) row.customer_facebook = customer_facebook;
  let { error } = await admin.from('orders').upsert(row, { onConflict: 'code' });
  // Chưa chạy facebook.sql (chưa có cột customer_facebook) thì vẫn lưu đơn như bình thường
  if (error && /customer_facebook/.test(error.message)) {
    delete row.customer_facebook;
    ({ error } = await admin.from('orders').upsert(row, { onConflict: 'code' }));
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}