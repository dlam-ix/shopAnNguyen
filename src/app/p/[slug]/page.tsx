import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { getSupabase } from '@/lib/supabase';
import { fmtTime, money, tagStyle } from '@/lib/format';
import { CONTACTS, contactLink } from '@/lib/shopInfo';
import { fixName, PRODUCT_GROUP } from '@/lib/fixName';
import '@/app/shop.css';

export const dynamic = 'force-dynamic';

type Params = Promise<{ slug: string }>;

const getProduct = cache(async (slug: string) => {
  const sb = getSupabase();
  const run = (cols: string): Promise<any> =>
    sb.from('products').select(`${cols},product_tags(tags(name))`).eq('slug', slug).eq('is_active', true).maybeSingle() as any;
  let res = await run('id,name,slug,description,price,image_url,created_at,old_price,price_updated_at');
  if (res.error) res = await run('id,name,slug,description,price,image_url,created_at'); // chưa chạy SQL đổi giá
  if (res.error || !res.data) return null;
  const d = res.data;
  const gr: any = await sb.from('tags').select('name').eq('group_name', PRODUCT_GROUP); // lỗi (chưa có cột group_name) thì bỏ qua
  const codes: string[] = gr.error ? [] : (gr.data || []).map((t: any) => t.name);
  return {
    id: d.id as string,
    name: fixName(d.name as string, codes),
    description: (d.description ?? null) as string | null,
    price: Number(d.price),
    old_price: d.old_price == null ? null : Number(d.old_price),
    price_updated_at: (d.price_updated_at ?? null) as string | null,
    image_url: (d.image_url ?? null) as string | null,
    created_at: d.created_at as string,
    tags: (d.product_tags || []).map((x: any) => x.tags?.name).filter(Boolean) as string[],
  };
});

// Khi dán link vào Zalo / Facebook sẽ hiện ảnh, tên và giá sản phẩm
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProduct(slug);
  if (!p) return { title: 'Không tìm thấy sản phẩm | List Order' };
  const title = `${p.name} - ${money(p.price)} | List Order`;
  const description = p.description?.trim().slice(0, 160) || `${p.name} giá ${money(p.price)} tại List Order.`;
  const images = p.image_url ? [p.image_url] : undefined;
  return {
    title,
    description,
    openGraph: { title, description, images, type: 'website', locale: 'vi_VN', siteName: 'List Order' },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export default async function ProductPage({ params }: { params: Params }) {
  const { slug } = await params;
  const p = await getProduct(slug);
  if (!p) notFound();

  const dir = p.old_price == null || p.old_price === p.price ? null : p.price > p.old_price ? 'up' : 'down';
  const text = `Chào shop, mình muốn hỏi mua: ${p.name} - ${money(p.price)}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.description || undefined,
    image: p.image_url || undefined,
    offers: { '@type': 'Offer', price: p.price, priceCurrency: 'VND' },
  };

  return (
    <div className="gh">
      <header className="gh-pp-top">
        <a className="gh-brand" href="/" aria-label="List Order">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="gh-logo" src="/logo.png" alt="" />
          <span className="gh-title">List Order</span>
        </a>
        <a className="gh-btn gh-linkbtn" href="/">← Xem cửa hàng</a>
      </header>

      <main className="gh-pp">
        <div className="gh-detail static">
          <div className="gh-detail-img">
            {p.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.image_url} alt={p.name} />
            ) : (
              <span className="muted">Chưa có hình ảnh</span>
            )}
          </div>
          <div className="gh-detail-info">
            <h1>{p.name}</h1>
            <div className="gh-pricebox gh-detail-price">
              {dir && <div className="gh-old">{money(p.old_price as number)}</div>}
              <div className="gh-price">
                {money(p.price)}
                {dir && <span className={`gh-dir ${dir}`}>{dir === 'up' ? 'tăng' : 'giảm'}</span>}
              </div>
            </div>
            {p.tags.length > 0 && (
              <div className="gh-tags">
                {p.tags.map((t) => (
                  <a key={t} className="gh-tag" style={tagStyle(t)} href={`/?tag=${encodeURIComponent(t)}`}>{t}</a>
                ))}
              </div>
            )}
            {p.description?.trim() && <p className="gh-detail-desc">{p.description}</p>}
            <ul className="gh-detail-meta">
              <li>Đăng {fmtTime(p.created_at)}</li>
              {dir && p.price_updated_at && (
                <li>Đổi giá {fmtTime(p.price_updated_at)}: {money(p.old_price as number)} → {money(p.price)}</li>
              )}
            </ul>
            <div className="gh-detail-actions">
              {CONTACTS.map((c, i) => (
                <a
                  key={c.url}
                  className={`${i === 0 ? 'gh-add' : 'gh-share'} gh-linkbtn`}
                  href={contactLink(c.url, text)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {c.label}
                </a>
              ))}
              <a className="gh-share gh-linkbtn" href="/">Xem thêm sản phẩm</a>
            </div>
          </div>
        </div>
      </main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </div>
  );
}