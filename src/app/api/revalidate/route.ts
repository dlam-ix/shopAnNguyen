import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { requireAdmin } from '@/lib/admin';

// Admin vừa thêm/sửa hàng hoặc tag -> xoá bản lưu tạm để khách thấy dữ liệu mới ngay
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  revalidateTag('shop');
  return NextResponse.json({ ok: true });
}
