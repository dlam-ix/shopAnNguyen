'use client';
import { useEffect, useMemo, useState } from 'react';
import AuthNav from '@/components/AuthNav';
import '../app/shop.css';

export type ShopProduct = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  sale_price: number | null;
  stock: number;
  image_url: string | null;
  created_at: string;
  tags: string[];
};

const CART_KEY = 'list-order-cart';
// Link nhắn tin của shop, ví dụ https://zalo.me/0901234567 hoặc https://m.me/ten-page (đặt trong .env.local)
const CONTACT_URL = process.env.NEXT_PUBLIC_CONTACT_URL;
const NEW_DAYS = 14;

const money = (n: number) => n.toLocaleString('vi-VN') + 'đ';
const unit = (p: ShopProduct) => p.sale_price ?? p.price;
const norm = (s: string) =>
  s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Màu phẳng, đậm như trang tham khảo. Mỗi tag luôn ra cùng một màu.
const PALETTE: [string, string][] = [
  ['#06b6d4', '#fff'], ['#1e2a78', '#fff'], ['#111827', '#facc15'], ['#f59e0b', '#fff'],
  ['#7c3aed', '#fff'], ['#16a34a', '#fff'], ['#dc2626', '#fff'], ['#475569', '#fff'],
  ['#db2777', '#fff'], ['#0ea5e9', '#fff'],
];
function tagStyle(name: string): React.CSSProperties {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const [bg, fg] = PALETTE[h % PALETTE.length];
  return { background: bg, color: fg, '--c': bg } as React.CSSProperties;
}

export default function Shop({
  products,
  failed,
  tagList,
}: {
  products: ShopProduct[];
  failed: boolean;
  tagList: { name: string; group: string | null }[];
}) {
  // ---------- giỏ hàng (lưu trong trình duyệt của khách) ----------
  const [cart, setCart] = useState<Record<string, number>>({});
  const [loaded, setLoaded] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CART_KEY);
      if (raw) setCart(JSON.parse(raw));
    } catch { /* bỏ qua */ }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* bỏ qua */ }
  }, [cart, loaded]);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const lines = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => ({ p: byId.get(id), qty }))
        .filter((l): l is { p: ShopProduct; qty: number } => !!l.p && l.p.stock > 0 && l.qty > 0)
        .map((l) => ({ p: l.p, qty: Math.min(l.qty, l.p.stock) })),
    [cart, byId],
  );
  const total = lines.reduce((sum, l) => sum + unit(l.p) * l.qty, 0);
  const count = lines.reduce((sum, l) => sum + l.qty, 0);

  function addToCart(p: ShopProduct) {
    setCart((c) => ({ ...c, [p.id]: Math.min((c[p.id] || 0) + 1, p.stock) }));
  }
  function setQty(p: ShopProduct, qty: number) {
    setCart((c) => {
      const next = { ...c };
      if (qty <= 0) delete next[p.id];
      else next[p.id] = Math.min(qty, p.stock);
      return next;
    });
  }
  function orderText() {
    const rows = lines.map((l) => `- ${l.p.name} x${l.qty}: ${money(unit(l.p) * l.qty)}`);
    return `Chào shop, mình muốn hỏi mua:\n${rows.join('\n')}\nTổng tạm tính: ${money(total)}`;
  }
  async function copyAndContact() {
    const text = orderText();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Sao chép nội dung này rồi gửi cho shop:', text);
    }
    if (CONTACT_URL) window.open(CONTACT_URL, '_blank', 'noopener');
  }

  // ---------- bộ lọc ----------
  const [search, setSearch] = useState('');
  const [selTags, setSelTags] = useState<string[]>([]);
  const [minP, setMinP] = useState('');
  const [maxP, setMaxP] = useState('');
  const [sort, setSort] = useState<'new' | 'asc' | 'desc'>('new');
  const [onlyStock, setOnlyStock] = useState(false);
  const [onlySale, setOnlySale] = useState(false);
  const [onlyNew, setOnlyNew] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [now] = useState(() => Date.now());

  const isNew = (p: ShopProduct) => now - new Date(p.created_at).getTime() < NEW_DAYS * 86400000;

  // Toàn bộ tag của shop (lấy từ bảng tags) + tag đang gắn trên sản phẩm
  const allTags = useMemo(
    () => Array.from(new Set([...tagList.map((t) => t.name), ...products.flatMap((p) => p.tags)])).sort((a, b) => a.localeCompare(b, 'vi')),
    [tagList, products],
  );
  const groupOf = useMemo(() => new Map(tagList.map((t) => [t.name, t.group])), [tagList]);

  // Nhóm tag (Hãng, Dòng sản phẩm, Series...). Tag chưa có nhóm vào "Khác".
  const groups = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const t of allTags) {
      const g = groupOf.get(t) || 'Khác';
      const arr = map.get(g) || [];
      arr.push(t);
      map.set(g, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) =>
      a === 'Khác' ? 1 : b === 'Khác' ? -1 : a.localeCompare(b, 'vi'),
    );
  }, [allTags, groupOf]);

  const base = useMemo(() => {
    const min = minP === '' ? null : Number(minP);
    const max = maxP === '' ? null : Number(maxP);
    const q = norm(search.trim());
    return products.filter((p) => {
      const price = unit(p);
      if (q && !norm(p.name).includes(q)) return false;
      if (min !== null && price < min) return false;
      if (max !== null && price > max) return false;
      if (onlyStock && p.stock <= 0) return false;
      if (onlySale && p.sale_price == null) return false;
      if (onlyNew && !isNew(p)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, search, minP, maxP, onlyStock, onlySale, onlyNew, now]);

  // Chỉ giữ sản phẩm có ĐỦ tất cả tag đã chọn
  const filtered = useMemo(() => {
    const list = base.filter((p) => selTags.every((t) => p.tags.includes(t)));
    if (sort === 'asc') list.sort((a, b) => unit(a) - unit(b));
    if (sort === 'desc') list.sort((a, b) => unit(b) - unit(a));
    return list;
  }, [base, selTags, sort]);

  // Số sản phẩm còn lại nếu bấm thêm từng tag (0 thì làm mờ)
  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of filtered) for (const t of p.tags) counts[t] = (counts[t] || 0) + 1;
    return counts;
  }, [filtered]);

  const hasFilter = !!(search || selTags.length || minP || maxP || onlyStock || onlySale || onlyNew);
  const activeCount = selTags.length + (minP || maxP ? 1 : 0) + [onlyStock, onlySale, onlyNew].filter(Boolean).length;
  function clearFilters() {
    setSearch(''); setSelTags([]); setMinP(''); setMaxP(''); setSort('new');
    setOnlyStock(false); setOnlySale(false); setOnlyNew(false);
  }
  const toggleTag = (t: string) =>
    setSelTags((old) => (old.includes(t) ? old.filter((x) => x !== t) : [...old, t]));

  return (
    <div className="gh">
      <header className="gh-top">
        <div className="gh-stripe" />
        <div className="gh-top-inner">
          <div className="gh-left">
            <input
              className="gh-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm Gundam / sản phẩm..."
              aria-label="Tìm sản phẩm"
            />
            <button className="gh-btn" onClick={() => setShowFilters((v) => !v)}>
              {showFilters ? '✕ Đóng lọc' : 'Lọc nâng cao'}
              {activeCount > 0 && <span className="badge">{activeCount}</span>}
            </button>
          </div>
          <div className="gh-center">
            <a className="gh-title" href="/">List Order</a>
            <div className="gh-sub">Danh sách hàng &amp; giá · Đang hiển thị {filtered.length} / {products.length} mẫu</div>
          </div>
          <div className="gh-right">
            <AuthNav />
            <button className="gh-cartbtn" onClick={() => setCartOpen(true)}>
              Giỏ hàng{count > 0 && <span className="badge">{count}</span>}
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="gh-panel">
            <div className="gh-panel-inner">
              <div className="gh-fcol">
                <h4>Phân loại</h4>
                <label className="gh-check"><input type="checkbox" checked={onlyStock} onChange={(e) => setOnlyStock(e.target.checked)} /> Có sẵn</label>
                <label className="gh-check"><input type="checkbox" checked={onlySale} onChange={(e) => setOnlySale(e.target.checked)} /> Giá tốt</label>
                <label className="gh-check"><input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} /> Hàng mới</label>
              </div>

              <div className="gh-fcol">
                <h4>Khoảng giá</h4>
                <input type="number" min="0" placeholder="Từ (đ)" value={minP} onChange={(e) => setMinP(e.target.value)} />
                <input type="number" min="0" placeholder="Đến (đ)" value={maxP} onChange={(e) => setMaxP(e.target.value)} />
                <select value={sort} onChange={(e) => setSort(e.target.value as 'new' | 'asc' | 'desc')}>
                  <option value="new">Mới nhất</option>
                  <option value="asc">Giá tăng dần</option>
                  <option value="desc">Giá giảm dần</option>
                </select>
              </div>

              {groups.length === 0 && (
                <div className="gh-fcol">
                  <h4>Tag</h4>
                  <div className="gh-fbox"><span className="muted">Shop chưa có tag nào.</span></div>
                </div>
              )}

              {groups.map(([group, names]) => (
                <div className="gh-fcol" key={group}>
                  <h4>{group === 'Khác' && groups.length === 1 ? 'Tag' : group}</h4>
                  <div className="gh-fbox">
                    {names.map((t) => {
                      const on = selTags.includes(t);
                      const n = tagCounts[t] || 0;
                      return (
                        <button
                          key={t}
                          className={`gh-chip ${on ? 'on' : ''}`}
                          style={tagStyle(t)}
                          disabled={!on && n === 0}
                          aria-pressed={on}
                          onClick={() => toggleTag(t)}
                        >
                          {on && '✓ '}{t}<i>{n}</i>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {selTags.length > 0 && (
                <div className="gh-hint">Chỉ hiện sản phẩm có đủ: {selTags.join(' + ')}</div>
              )}
              {hasFilter && <button className="gh-clear" onClick={clearFilters}>Xóa tất cả bộ lọc</button>}
            </div>
          </div>
        )}
      </header>

      <main className="gh-main">
        {failed && (
          <div className="notice" style={{ marginBottom: 14 }}>
            Chưa tải được dữ liệu. Xem lỗi chi tiết trong terminal đang chạy <code>npm run dev</code>.
          </div>
        )}

        <section className="gh-grid">
          {filtered.map((p) => {
            const inCart = cart[p.id] || 0;
            const soldOut = p.stock <= 0;
            const off = p.sale_price != null ? Math.round((1 - p.sale_price / p.price) * 100) : 0;
            return (
              <article className={`gh-card ${p.sale_price != null ? 'sale' : ''} ${soldOut ? 'out' : ''}`} key={p.id} title={p.description || p.name}>
                {p.sale_price != null ? (
                  <span className="gh-ribbon sale">SALE -{off}%</span>
                ) : isNew(p) ? (
                  <span className="gh-ribbon">NEW</span>
                ) : null}
                <div className="gh-img">
                  {p.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.image_url} alt={p.name} loading="lazy" />
                  ) : (
                    'Chưa có hình ảnh'
                  )}
                </div>
                {soldOut && <span className="gh-soldout">HẾT HÀNG</span>}
                <div className="gh-price">{money(unit(p))}</div>
                {p.sale_price != null && <div className="gh-old">{money(p.price)}</div>}
                <h3 className="gh-name">{p.name}</h3>
                <div className="gh-tags">
                  {p.tags.map((t) => (
                    <button
                      key={t}
                      className={`gh-tag ${selTags.includes(t) ? 'on' : ''}`}
                      style={tagStyle(t)}
                      title="Lọc theo tag này"
                      onClick={() => toggleTag(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {!soldOut && <div className="gh-stock">Còn {p.stock} sản phẩm</div>}
                <button className="gh-add" disabled={soldOut || inCart >= p.stock} onClick={() => addToCart(p)}>
                  {soldOut ? 'Hết hàng' : inCart >= p.stock ? 'Đã thêm tối đa' : inCart ? `Thêm nữa (${inCart})` : '+ Thêm vào giỏ'}
                </button>
              </article>
            );
          })}
        </section>

        {!filtered.length && !failed && (
          <p className="muted">
            {products.length ? 'Không có sản phẩm nào khớp bộ lọc.' : 'Chưa có sản phẩm. Chủ cửa hàng có thể thêm sản phẩm trong trang quản trị.'}
          </p>
        )}
      </main>

      <footer className="footer">© {new Date().getFullYear()} List Order · Build your universe.</footer>

      {cartOpen && (
        <>
          <div className="overlay" onClick={() => setCartOpen(false)} />
          <aside className="drawer" role="dialog" aria-label="Giỏ hàng">
            <div className="between">
              <h2 style={{ margin: 0 }}>Giỏ hàng</h2>
              <button className="btn secondary" onClick={() => setCartOpen(false)}>Đóng</button>
            </div>

            {!lines.length ? (
              <p className="muted" style={{ marginTop: 24 }}>Giỏ hàng đang trống. Hãy chọn vài mô hình nhé.</p>
            ) : (
              <>
                <div className="cartlist">
                  {lines.map(({ p, qty }) => (
                    <div className="cartitem" key={p.id}>
                      <div className="grow">
                        <strong>{p.name}</strong>
                        <div className="muted">{money(unit(p))} × {qty} = <b>{money(unit(p) * qty)}</b></div>
                      </div>
                      <div className="qty">
                        <button aria-label="Giảm" onClick={() => setQty(p, qty - 1)}>−</button>
                        <span>{qty}</span>
                        <button aria-label="Tăng" disabled={qty >= p.stock} onClick={() => setQty(p, qty + 1)}>+</button>
                      </div>
                      <button className="linkbtn" aria-label={'Bỏ ' + p.name} onClick={() => setQty(p, 0)}>✕</button>
                    </div>
                  ))}
                </div>
                <div className="carttotal between">
                  <span>Tạm tính</span>
                  <strong>{money(total)}</strong>
                </div>
                <button className="btn" style={{ width: '100%' }} onClick={copyAndContact}>
                  {CONTACT_URL ? 'Sao chép danh sách & nhắn shop' : 'Sao chép danh sách để gửi shop'}
                </button>
                {copied && <p className="notice success" style={{ marginTop: 10 }}>Đã sao chép. Dán vào tin nhắn gửi shop nhé.</p>}
                <button className="linkbtn" style={{ marginTop: 12 }} onClick={() => setCart({})}>Xóa toàn bộ giỏ</button>
              </>
            )}
          </aside>
        </>
      )}
    </div>
  );
}