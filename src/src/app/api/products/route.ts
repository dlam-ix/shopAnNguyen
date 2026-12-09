import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin';

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });

  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Dữ liệu không hợp lệ.' }, { status: 400 });

  const { name, slug, description, price, sale_price, stock, image_url, tag_ids } = body;
  const priceNum = Number(price);
  const stockNum = Number(stock);
  const saleNum = sale_price == null || sale_price === '' ? null : Number(sale_price);

  if (
    !name || !slug ||
    !Number.isFinite(priceNum) || priceNum < 0 ||
    !Number.isInteger(stockNum) || stockNum < 0 ||
    (saleNum !== null && (!Number.isFinite(saleNum) || saleNum < 0 || saleNum >= priceNum))
  ) {
    return NextResponse.json({ error: 'Thông tin sản phẩm không hợp lệ.' }, { status: 400 });
  }
  if (!Array.isArray(tag_ids) || tag_ids.length === 0) {
    return NextResponse.json({ error: 'Sản phẩm phải có ít nhất 1 hashtag (tag_ids).' }, { status: 400 });
  }

  const { data, error } = await auth.supabase
    .from('products')
    .insert({ name, slug, description, price: priceNum, sale_price: saleNum, stock: stockNum, image_url })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const { error: tagErr } = await auth.supabase
    .from('product_tags')
    .insert(tag_ids.map((tag_id: string) => ({ product_id: data.id, tag_id })));
  if (tagErr) {
    await auth.supabase.from('products').delete().eq('id', data.id); // hoàn tác
    return NextResponse.json({ error: tagErr.message }, { status: 400 });
  }
  return NextResponse.json({ product: data }, { status: 201 });
}
