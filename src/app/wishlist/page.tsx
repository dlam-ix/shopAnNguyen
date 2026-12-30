'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { useWishlist } from '@/lib/useWishlist';
import { fixName } from '@/lib/fixName';
import { money } from '@/lib/format';
import HeartIcon from '@/components/HeartIcon';
import '@/app/checkout/checkout.css';
import './wishlist.css';

type P = { id: string; name: string; slug: string; price: number; image_url: string | null; is_active: boolean };

export default function Wishlist() {
  const w = useWishlist();
  const [prods, setProds] = useState<Record<string, P>>({});
  const [busy, setBusy] = useState(true);

  // Lấy thông tin các sản phẩm đã thả tim (chia nhóm 100 id cho mỗi lần hỏi)
  useEffect(() => {
    if (!w.loaded) return;
    const need = w.ids.filter((id) => !(id in prods));
    if (!need.length) { setBusy(false); return; }
    let alive = true;
    (async () => {
      const s = getSupabase();
      const got: Record<string, P> = {};
      for (let i = 0; i < need.length; i += 100) {
        const { data } = await s.from('products').select('id,name,slug,price,image_url,is_active').in('id', need.slice(i, i + 100));
        for (const r of (data as any[]) || []) got[r.id] = { id: r.id, name: fixName(r.name), slug: r.slug, price: Number(r.price), image_url: r.image_url, is_active: r.is_active !== false };
      }
      if (alive) { setProds((p) => ({ ...p, ...got })); setBusy(false); }
    })();
    return () => { alive = false; };
  }, [w.loaded, w.ids, prods]);

  const list = w.ids.map((id) => prods[id]).filter((p): p is P => !!p && p.is_active);

  return (
    <div className="pay wl">
      <header className="pay-top">
        <div className="pay-top-in">
          <a className="pay-brand" href="/">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/logo.png" alt="" />List Order</a>
          <a className="pay-back" href="/">← Về cửa hàng</a>
        </div>
      </header>
      <main className="pay-main">
        <div className="pay-title"><h1>Wishlist {w.ids.length > 0 && <span className="pay-code"><b>{list.length}</b> mẫu</span>}</h1></div>
        <p className="wl-sub">Những mẫu bạn muốn có nhưng chưa mua được. Bấm trái tim ở sản phẩm để thêm vào đây, khi nào sẵn sàng thì quay lại đặt nhé.</p>

        {w.loaded && !w.loggedIn && (
          <div className="wl-tip">
            <span>Bạn chưa đăng nhập nên danh sách chỉ lưu trên trình duyệt này. Đăng nhập để giữ danh sách ở mọi thiết bị.</span>
            <a href="/account">Đăng nhập</a>
          </div>
        )}

        {(!w.loaded || busy) && <div className="wl-empty">Đang tải...</div>}
        {w.loaded && !busy && !list.length && (
          <div className="wl-empty">
            <div className="ico"><HeartIcon filled={false} size={44} /></div>
            Wishlist của bạn đang trống.<br />
            <a className="pay-back" href="/">Đi xem sản phẩm →</a>
          </div>
        )}

        <div className="wl-grid">
          {list.map((p) => (
            <article className="wl-card" key={p.id}>
              <button className="wl-x" onClick={() => w.toggle(p.id)} aria-label="Bỏ khỏi yêu thích" title="Bỏ khỏi yêu thích"><HeartIcon filled size={18} /></button>
              <a className="wl-img" href={`/p/${p.slug}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p.image_url ? <img src={p.image_url} alt={p.name} loading="lazy" /> : null}
              </a>
              <div className="wl-body">
                <a className="wl-name" href={`/p/${p.slug}`}>{p.name}</a>
                <div className="wl-price">{money(p.price)}</div>
                <div className="wl-acts">
                  <a className="wl-btn main" href={`/p/${p.slug}`}>Xem sản phẩm</a>
                </div>
              </div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}