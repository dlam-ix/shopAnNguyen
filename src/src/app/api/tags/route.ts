import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin';

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });

  const body = await request.json().catch(() => null);
  const name = body?.name?.toString().trim();
  const slug = body?.slug?.toString().trim();
  if (!name || !slug) return NextResponse.json({ error: 'Thiếu tên hoặc slug.' }, { status: 400 });

  const { data, error } = await auth.supabase.from('tags').insert({ name, slug }).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ tag: data }, { status: 201 });
}
