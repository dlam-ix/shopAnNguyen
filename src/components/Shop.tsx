'use client';
import { useEffect, useMemo, useState } from 'react';
import AuthNav from '@/components/AuthNav';
import { getSupabase } from '@/lib/supabase';
import ThemeToggle from '@/components/ThemeToggle';
import '@/app/shop.css';

export type ShopProduct = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  created_at: string;
  old_price: number | null;
  price_updated_at: string | null;
  tags: string[];
};

const CART_KEY = 'list-order-cart';
// Link nhắn tin của shop, ví dụ https://zalo.me/0901234567 hoặc https://m.me/ten-page (đặt trong .env.local)
const CONTACT_URL = process.env.NEXT_PUBLIC_CONTACT_URL;
const NEW_DAYS = 7; // nhãn NEW chỉ hiện trong số ngày này kể từ lúc admin đăng

const money = (n: number) => n.toLocaleString('vi-VN') + 'đ';
const PAGE_SIZE = 35;
const unit = (p: ShopProduct) => p.price;
// Giá vừa đổi: 'up' = tăng, 'down' = giảm, null = chưa đổi
const priceDir = (p: ShopProduct): 'up' | 'down' | null =>
  p.old_price == null || p.old_price === p.price ? null : p.price > p.old_price ? 'up' : 'down';
const norm = (s: string) =>
  s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Thời điểm admin đăng sản phẩm, luôn tính theo giờ Việt Nam
function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const g = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  return `${g('hour')}:${g('minute')} ${g('day')}/${g('month')}/${g('year')}`;
}

// Mỗi tag một sắc (hue) cố định theo tên; độ sáng/độ đậm do CSS lo để chữ luôn dễ đọc ở cả giao diện sáng và tối.
const HUES = [0, 22, 42, 85, 140, 165, 190, 210, 235, 265, 290, 330];
function tagStyle(name: string): React.CSSProperties {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = HUES[h % HUES.length];
  return { '--h': hue, '--c': `hsl(${hue} 70% 42%)` } as React.CSSProperties;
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
  const [cartKey, setCartKey] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [zoom, setZoom] = useState<ShopProduct | null>(null);

  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setZoom(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom]);

  // Mỗi tài khoản (và khách chưa đăng nhập) có giỏ riêng, tránh lẫn giỏ khi đổi tài khoản trên cùng một máy
  useEffect(() => {
    let active = true;
    const keyFor = (userId?: string) => `${CART_KEY}:${userId ?? 'guest'}`;
    try { localStorage.removeItem(CART_KEY); } catch { /* bỏ qua giỏ dùng chung của bản cũ */ }
    try {
      const s = getSupabase();
      s.auth.getSession().then(({ data }) => {
        if (active) setCartKey(keyFor(data.session?.user.id));
      });
      const { data: sub } = s.auth.onAuthStateChange((_e, session) => {
        setTimeout(() => { if (active) setCartKey(keyFor(session?.user.id)); }, 0);
      });
      return () => { active = false; sub.subscription.unsubscribe(); };
    } catch {
      setCartKey(keyFor());
      return () => { active = false; };
    }
  }, []);

  useEffect(() => {
    if (!cartKey) return;
    let next: Record<string, number> = {};
    try {
      const raw = localStorage.getItem(cartKey);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object') next = parsed;
    } catch { /* bỏ qua */ }
    setCart(next);
    setLoadedKey(cartKey);
  }, [cartKey]);

  useEffect(() => {
    if (!cartKey || loadedKey !== cartKey) return;
    try { localStorage.setItem(cartKey, JSON.stringify(cart)); } catch { /* bỏ qua */ }
  }, [cart, cartKey, loadedKey]);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const lines = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => ({ p: byId.get(id), qty }))
        .filter((l): l is { p: ShopProduct; qty: number } => !!l.p && l.qty > 0),
    [cart, byId],
  );
  const total = lines.reduce((sum, l) => sum + unit(l.p) * l.qty, 0);
  const count = lines.reduce((sum, l) => sum + l.qty, 0);

  function addToCart(p: ShopProduct) {
    setCart((c) => ({ ...c, [p.id]: (c[p.id] || 0) + 1 }));
  }
  function setQty(p: ShopProduct, qty: number) {
    setCart((c) => {
      const next = { ...c };
      if (qty <= 0) delete next[p.id];
      else next[p.id] = qty;
      return next;
    });
  }
  function orderText() {
    const rows = lines.map((l) => `- ${l.p.name} x${l.qty}: ${money(unit(l.p) * l.qty)}`);
    return `Chào shop, mình muốn hỏi mua:\n${rows.join('\n')}\nTổng tạm tính: ${money(total)}`;
  }
  // Link m.me của Messenger cho phép gắn sẵn nội dung tin nhắn; các link khác (Zalo...) thì mở nguyên
  function contactLink(text: string): string | null {
    if (!CONTACT_URL) return null;
    try {
      const u = new URL(CONTACT_URL);
      if (u.hostname === 'm.me') u.searchParams.set('text', text);
      return u.toString();
    } catch {
      return CONTACT_URL;
    }
  }
  // Chỉ sao chép; việc mở chat do thẻ <a> bên dưới đảm nhiệm nên trình duyệt không chặn được
  function copyOrder() {
    const text = orderText();
    const copy = navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard'));
    copy
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 4000);
      })
      .catch(() => window.prompt('Sao chép nội dung này rồi gửi cho shop:', text));
  }

  // ---------- bộ lọc ----------
  const [search, setSearch] = useState('');
  const [selTags, setSelTags] = useState<string[]>([]);
  const [minP, setMinP] = useState('');
  const [maxP, setMaxP] = useState('');
  const [sort, setSort] = useState<'new' | 'asc' | 'desc'>('new');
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
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, search, minP, maxP]);

  // Chỉ giữ sản phẩm có ĐỦ tất cả tag đã chọn
  const filtered = useMemo(() => {
    const list = base.filter((p) => selTags.every((t) => p.tags.includes(t)));
    if (sort === 'asc') list.sort((a, b) => unit(a) - unit(b));
    if (sort === 'desc') list.sort((a, b) => unit(b) - unit(a));
    return list;
  }, [base, selTags, sort]);

  // Phân trang: mỗi trang PAGE_SIZE sản phẩm, đổi bộ lọc thì về trang 1
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [search, selTags, minP, maxP, sort]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const curPage = Math.min(page, totalPages);
  const pageItems = useMemo(
    () => filtered.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE),
    [filtered, curPage],
  );
  const pageNumbers = useMemo(() => {
    const keep = new Set([1, totalPages, curPage - 1, curPage, curPage + 1]);
    const nums = Array.from(keep).filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
    const out: (number | 'gap')[] = [];
    nums.forEach((n, i) => {
      if (i && n - nums[i - 1] > 1) out.push('gap');
      out.push(n);
    });
    return out;
  }, [curPage, totalPages]);
  function goPage(n: number) {
    setPage(Math.min(Math.max(1, n), totalPages));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Số sản phẩm còn lại nếu bấm thêm từng tag (0 thì làm mờ)
  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of filtered) for (const t of p.tags) counts[t] = (counts[t] || 0) + 1;
    return counts;
  }, [filtered]);

  const hasFilter = !!(search || selTags.length || minP || maxP);
  const activeCount = selTags.length + (minP || maxP ? 1 : 0);
  function clearFilters() {
    setSearch(''); setSelTags([]); setMinP(''); setMaxP(''); setSort('new');
  }
  const toggleTag = (t: string) =>
    setSelTags((old) => (old.includes(t) ? old.filter((x) => x !== t) : [...old, t]));

  return (
    <div className="gh">
      <header className="gh-top">
        <div className="gh-stripe" />
        <div className="gh-top-inner">
          <a className="gh-brand" href="/" aria-label="List Order">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="gh-logo" src="/logo.png" alt="" />
            <span className="gh-title">List Order</span>
          </a>

          <div className="gh-searchwrap">
            <div className="gh-searchrow">
              <form
                className="gh-searchbox"
                role="search"
                onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo({ top: 0 }); }}
              >
                <input
                  className="gh-search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm Gundam / sản phẩm..."
                  aria-label="Tìm sản phẩm"
                />
                {search && (
                  <button type="button" className="gh-clearq" aria-label="Xóa từ khóa" onClick={() => setSearch('')}>✕</button>
                )}
                <button type="submit" className="gh-searchbtn">Tìm kiếm</button>
              </form>
              <button className="gh-btn" onClick={() => setShowFilters((v) => !v)}>
                {showFilters ? '✕ Đóng lọc' : 'Lọc nâng cao'}
                {activeCount > 0 && <span className="badge">{activeCount}</span>}
              </button>
            </div>
          </div>

          <div className="gh-right">
            <ThemeToggle />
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
          {pageItems.map((p) => {
            const inCart = cart[p.id] || 0;
            return (
              <article className="gh-card" key={p.id} title={p.description || p.name}>
                {isNew(p) && <span className="gh-ribbon">NEW</span>}
                <div className="gh-img">
                  {p.image_url ? (
                    <button type="button" className="gh-imgbtn" onClick={() => setZoom(p)} aria-label={'Phóng to ảnh ' + p.name}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.image_url} alt={p.name} loading="lazy" />
                    </button>
                  ) : (
                    'Chưa có hình ảnh'
                  )}
                </div>
                <div className="gh-pricebox">
                  {priceDir(p) && <div className="gh-old">{money(p.old_price as number)}</div>}
                  <div className="gh-price">
                    {money(unit(p))}
                    {priceDir(p) && (
                      <span className={`gh-dir ${priceDir(p)}`}>{priceDir(p) === 'up' ? 'tăng' : 'giảm'}</span>
                    )}
                  </div>
                </div>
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
                <div className="gh-time">
                  Đăng {fmtTime(p.created_at)}
                  {priceDir(p) && p.price_updated_at && <><br />Đổi giá {fmtTime(p.price_updated_at)}</>}
                </div>
                <button className="gh-add" onClick={() => addToCart(p)}>
                  {inCart ? `Thêm nữa (${inCart})` : '+ Thêm vào giỏ'}
                </button>
              </article>
            );
          })}
        </section>

        {totalPages > 1 && (
          <nav className="gh-pager" aria-label="Phân trang">
            <button className="gh-pg" disabled={curPage === 1} onClick={() => goPage(curPage - 1)}>‹ Trước</button>
            {pageNumbers.map((n, i) =>
              n === 'gap' ? (
                <span key={`g${i}`} className="gh-pg-gap">…</span>
              ) : (
                <button
                  key={n}
                  className={`gh-pg ${n === curPage ? 'on' : ''}`}
                  aria-current={n === curPage ? 'page' : undefined}
                  onClick={() => goPage(n)}
                >
                  {n}
                </button>
              ),
            )}
            <button className="gh-pg" disabled={curPage === totalPages} onClick={() => goPage(curPage + 1)}>Sau ›</button>
          </nav>
        )}

        {!filtered.length && !failed && (
          <p className="muted">
            {products.length ? 'Không có sản phẩm nào khớp bộ lọc.' : 'Chưa có sản phẩm. Chủ cửa hàng có thể thêm sản phẩm trong trang quản trị.'}
          </p>
        )}
        {!failed && (
          <p className="gh-foot-count">
            {filtered.length} / {products.length} mẫu{totalPages > 1 && <> · Trang {curPage}/{totalPages}</>}
          </p>
        )}
      </main>

      <footer className="footer">© {new Date().getFullYear()} List Order · Build your universe.</footer>

      {zoom && zoom.image_url && (
        <div className="gh-lightbox" role="dialog" aria-label={zoom.name} onClick={() => setZoom(null)}>
          <button className="gh-lb-close" aria-label="Đóng" onClick={() => setZoom(null)}>✕</button>
          <figure className="gh-lb-box" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={zoom.image_url} alt={zoom.name} />
            <figcaption>
              <strong>{zoom.name}</strong>
              <span>{money(unit(zoom))} · Đăng {fmtTime(zoom.created_at)}</span>
            </figcaption>
          </figure>
        </div>
      )}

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
                        <button aria-label="Tăng" onClick={() => setQty(p, qty + 1)}>+</button>
                      </div>
                      <button className="linkbtn" aria-label={'Bỏ ' + p.name} onClick={() => setQty(p, 0)}>✕</button>
                    </div>
                  ))}
                </div>
                <div className="carttotal between">
                  <span>Tạm tính</span>
                  <strong>{money(total)}</strong>
                </div>
                {CONTACT_URL ? (
                  <a
                    className="btn"
                    style={{ width: '100%' }}
                    href={contactLink(orderText()) ?? CONTACT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={copyOrder}
                  >
                    Nhắn shop với danh sách này
                  </a>
                ) : (
                  <button className="btn" style={{ width: '100%' }} onClick={copyOrder}>
                    Sao chép danh sách để gửi shop
                  </button>
                )}
                {copied && <p className="notice success" style={{ marginTop: 10 }}>Đã sao chép danh sách. Nếu ô soạn tin còn trống, dán vào rồi gửi cho shop nhé.</p>}
                <button className="linkbtn" style={{ marginTop: 12 }} onClick={() => setCart({})}>Xóa toàn bộ giỏ</button>
              </>
            )}
          </aside>
        </>
      )}
    </div>
  );
}