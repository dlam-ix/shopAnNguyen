import { Suspense } from 'react';
import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase';
import Shop, { type ShopProduct } from '@/components/Shop';
import ShopSkeleton from '@/components/ShopSkeleton';
import { parseQuery } from '@/lib/shopQuery';
import { fixName, PRODUCT_GROUP } from '@/lib/fixName';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Danh sách được lưu tạm 60 giây trên server (khách sau không phải đợi Supabase).
// Admin lưu thay đổi -> /api/revalidate xoá bản lưu tạm ngay. Lỗi thì throw để KHÔNG bị lưu lại.
const PAGE = 1000;
const countActive = unstable_cache(
  async () => {
    const r: any = await getSupabase().from('products').select('id', { count: 'exact', head: true }).eq('is_active', true);
    if (r.error || r.count == null) throw new Error(r.error?.message || 'count failed');
    return r.count as number;
  },
  ['shop-count'],
  { revalidate: 600, tags: ['shop'] },
);

// Không tải mô tả ở danh sách (mô tả chỉ tải khi khách mở chi tiết sản phẩm)
const fetchPage = unstable_cache(
  async (from: number, tagCols: string, priceCols: boolean, pinCol: boolean) => {
    const extra = (priceCols ? ',old_price,price_updated_at' : '') + (pinCol ? ',pinned_at' : '');
    const r: any = await getSupabase()
      .from('products')
      .select(`id,name,slug,price,image_url,created_at${extra},product_tags(tags(${tagCols}))`)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (r.error) throw new Error(r.error.message);
    return (r.data || []) as any[];
  },
  ['shop-page'],
  { revalidate: 600, tags: ['shop'] },
);

// Số khách thả tim mỗi sản phẩm (view wishlist_counts). Chưa chạy wishlist-count.sql thì trả về rỗng, không báo lỗi.
const fetchWishCounts = unstable_cache(
  async () => {
    const r: any = await getSupabase().from('wishlist_counts').select('product_id,n').limit(5000);
    if (r.error) throw new Error(r.error.message);
    const m: Record<string, number> = {};
    for (const x of r.data || []) m[x.product_id] = Number(x.n) || 0;
    return m;
  },
  ['shop-wish-counts'],
  { revalidate: 600, tags: ['shop'] },
);

// Số người đã mua thật mỗi mẫu (đơn shop đã xác nhận cọc / hoàn tất), tính theo slug trong đơn.
// Mỗi đơn chỉ tính 1 lần cho mỗi mẫu. Đơn cũ chưa lưu slug thì bỏ qua. Chỉ đọc ở server, không lộ thông tin khách.
const fetchBuyCounts = unstable_cache(
  async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !service) throw new Error('no service key');
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const r: any = await admin.from('orders').select('items').in('status', ['deposited', 'paid', 'done']).limit(5000);
    if (r.error) throw new Error(r.error.message);
    const m: Record<string, number> = {};
    for (const o of r.data || []) {
      const seen = new Set<string>();
      for (const i of Array.isArray(o.items) ? o.items : []) if (i?.slug) seen.add(String(i.slug));
      for (const slug of seen) m[slug] = (m[slug] || 0) + 1;
    }
    return m;
  },
  ['shop-buy-counts'],
  { revalidate: 600, tags: ['shop'] },
);

const fetchTags = unstable_cache(
  async () => {
    let tr: any = await getSupabase().from('tags').select('name,group_name').order('name');
    if (tr.error) tr = await getSupabase().from('tags').select('name').order('name'); // chưa có cột group_name
    if (tr.error) throw new Error(tr.error.message);
    return (tr.data || []) as any[];
  },
  ['shop-tags'],
  { revalidate: 600, tags: ['shop'] },
);

// Tải TẤT CẢ các trang 1000 dòng SONG SONG
async function fetchProducts(tagCols: string, priceCols: boolean, pinCol = true): Promise<any> {
  try {
    const total = await countActive().catch(() => PAGE);
    const starts: number[] = [];
    for (let f = 0; f < Math.max(total, 1); f += PAGE) starts.push(f);
    const pages = await Promise.all(starts.map((f) => fetchPage(f, tagCols, priceCols, pinCol)));
    // Phòng khi đếm sai/thiếu: trang cuối còn đầy thì tải tiếp cho tới khi hết
    let last = pages[pages.length - 1] || [];
    let next = starts[starts.length - 1] + PAGE;
    while (last.length >= PAGE && next < 50000) {
      last = await fetchPage(next, tagCols, priceCols, pinCol);
      pages.push(last);
      next += PAGE;
    }
    return { data: pages.flat(), error: null };
  } catch (e: any) {
    return { data: null, error: e };
  }
}

export default function Home({ searchParams }: { searchParams: SearchParams }) {
  // Suspense: hiện khung xám ngay, sản phẩm đổ vào khi lấy xong dữ liệu
  return (
    <Suspense fallback={<ShopSkeleton />}>
      <ShopData searchParams={searchParams} />
    </Suspense>
  );
}

async function ShopData({ searchParams }: { searchParams: SearchParams }) {
  const initial = parseQuery(await searchParams);
  let products: ShopProduct[] = [];
  let tagList: { name: string; group: string | null }[] = [];
  let failed = false;

  try {
    // Thiếu cột group_name hoặc old_price/price_updated_at (chưa chạy SQL) thì vẫn hiển thị bình thường
    let res: any = null;
    for (const pin of [true, false]) {
      for (const [cols, withPrice] of [['name,group_name', true], ['name', true], ['name,group_name', false], ['name', false]] as const) {
        res = await fetchProducts(cols, withPrice, pin);
        if (!res.error) break;
      }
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
        name: fixName(p.name),
        slug: p.slug,
        description: null,
        price: Number(p.price),
        image_url: p.image_url,
        created_at: p.created_at,
        old_price: p.old_price == null ? null : Number(p.old_price),
        price_updated_at: p.price_updated_at ?? null,
        pinned_at: p.pinned_at ?? null,
        tags,
      };
    });
  } catch (e: any) {
    console.error('SUPABASE ERROR:', e?.message ?? e);
    failed = true;
  }

  // Tất cả tag của shop (kể cả tag chưa gắn cho sản phẩm nào)
  try {
    const rows = await fetchTags();
    tagList = rows.map((t: any) => ({ name: t.name, group: t.group_name ?? null }));
  } catch (e: any) {
    console.error('TAGS ERROR:', e?.message ?? e);
  }

  // Tag trong nhóm "Dòng sản phẩm" cũng tự viết HOA trong tên sản phẩm (ngoài các mã có sẵn như HG, MG...)
  const codes = tagList.filter((t) => t.group === PRODUCT_GROUP).map((t) => t.name);
  if (codes.length) products = products.map((p) => ({ ...p, name: fixName(p.name, codes) }));

  let wishCounts: Record<string, number> = {};
  try { wishCounts = await fetchWishCounts(); } catch { /* chưa có bảng/view thì bỏ qua */ }

  // Số hiển thị cạnh tim = số người thả tim + số người đã mua thật
  try {
    const buys = await fetchBuyCounts();
    for (const p of products) if (buys[p.slug]) wishCounts[p.id] = (wishCounts[p.id] || 0) + buys[p.slug];
  } catch { /* không đọc được đơn thì chỉ hiện số tim */ }

  return <Shop products={products} failed={failed} tagList={tagList} initial={initial} wishCounts={wishCounts} />;
}