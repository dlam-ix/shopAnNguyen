import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

// Khách đã đăng nhập xem các đơn của chính mình (khớp theo email tài khoản).
// Dùng service role ở server nên không cần mở quyền đọc bảng orders cho khách.
export async function GET(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) return NextResponse.json({ error: 'Thiếu cấu hình Supabase.' }, { status: 500 });

  const header = request.headers.get('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return NextResponse.json({ error: 'Bạn cần đăng nhập.' }, { status: 401 });

  const { data: u, error: ue } = await createClient(url, anon, { auth: { persistSession: false } }).auth.getUser(token);
  const email = u?.user?.email;
  if (ue || !email) return NextResponse.json({ error: 'Phiên đăng nhập không hợp lệ.' }, { status: 401 });

  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data, error } = await admin
    .from('orders')
    .select('code,created_at,plan,total,items,status,reported_at,bill_url')
    .eq('customer_email', email)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const orders = (data || []).map((o: any) => ({
    code: o.code,
    created_at: o.created_at,
    plan: o.plan,
    total: o.total,
    items: o.items,
    status: o.status,
    reported_at: o.reported_at ?? null,
    has_bill: !!o.bill_url, // không gửi đường dẫn ảnh bill, chỉ cho biết đã gửi hay chưa
  }));
  return NextResponse.json({ orders }, { headers: { 'Cache-Control': 'no-store' } });
}
