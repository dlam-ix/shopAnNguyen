import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

// Khách hỏi trạng thái đơn của mình theo mã đơn (chỉ trả về trạng thái, không lộ thông tin khác)
export async function GET(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) return NextResponse.json({ error: 'Thiếu cấu hình Supabase.' }, { status: 500 });
  const code = new URL(request.url).searchParams.get('code')?.trim() || '';
  if (!/^LO[A-Z0-9]{5}$/.test(code)) return NextResponse.json({ error: 'Mã đơn không hợp lệ.' }, { status: 400 });
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data, error } = await admin.from('orders').select('status').eq('code', code).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ status: data?.status ?? null }, { headers: { 'Cache-Control': 'no-store' } });
}
