import { getSupabase } from '@/lib/supabase';
import Shop, { type ShopProduct } from '@/components/Shop';

export const dynamic = 'force-dynamic';

async function fetchProducts(tagCols: string, priceCols: boolean): Promise<any> {
  const extra = priceCols ? ',old_price,price_updated_at' : '';
  return getSupabase()
    .from('products')
    .select(`id,name,description,price,image_url,created_at${extra},product_tags(tags(${tagCols}))`)
    .eq('is_active', true)
    .order('created_at', { ascending: false });
}

export default async function Home() {
  let products: ShopProduct[] = [];
  let tagList: { name: string; group: string | null }[] = [];
  let failed = false;

  try {
    // Thiếu cột group_name hoặc old_price/price_updated_at (chưa chạy SQL) thì vẫn hiển thị bình thường
    let res: any = null;
    for (const [cols, withPrice] of [['name,group_name', true], ['name', true], ['name,group_name', false], ['name', false]] as const) {
      res = await fetchProducts(cols, withPrice);
      if (!res.error) break;
    }
    if (res.error) throw res.error;

    products = (res.data || []).map((p: any) => {
      const tags: string[] = [];
      for (const x of p.product_tags || []) {
        const name = x.tags?.name;
        if (!name) continue;
        tags.push(name);
      }
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        price: Number(p.price),
        image_url: p.image_url,
        created_at: p.created_at,
        old_price: p.old_price == null ? null : Number(p.old_price),
        price_updated_at: p.price_updated_at ?? null,
        tags,
      };
    });
  } catch (e: any) {
    console.error('SUPABASE ERROR:', e?.message ?? e);
    failed = true;
  }

  // Tất cả tag của shop (kể cả tag chưa gắn cho sản phẩm nào)
  try {
    let tr: any = await getSupabase().from('tags').select('name,group_name').order('name');
    if (tr.error) tr = await getSupabase().from('tags').select('name').order('name'); // chưa có cột group_name
    if (tr.error) throw tr.error;
    tagList = (tr.data || []).map((t: any) => ({ name: t.name, group: t.group_name ?? null }));
  } catch (e: any) {
    console.error('TAGS ERROR:', e?.message ?? e);
  }

  return <Shop products={products} failed={failed} tagList={tagList} />;
}