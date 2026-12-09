import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin';

type Ctx = { params: Promise<{ id: string }> };
const ALLOWED = ['name', 'description', 'price', 'sale_price', 'stock', 'is_active', 'image_url'];

export async function PATCH(request: Request, { params }: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });

  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Dữ liệu không hợp lệ.' }, { status: 400 });

  const update = Object.fromEntries(Object.entries(body).filter(([k]) => ALLOWED.includes(k)));
  if (!Object.keys(update).length) return NextResponse.json({ error: 'Không có trường nào để cập nhật.' }, { status: 400 });

  const { data, error } = await auth.supabase.from('products').update(update).eq('id', id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ product: data });
}

export async function DELETE(request: Request, { params }: Ctx) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });

  const { id } = await params;
  const { error } = await auth.supabase.from('products').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
