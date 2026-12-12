'use client';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import AuthNav from '@/components/AuthNav';
import { getSupabase } from '@/lib/supabase';
import ThemeToggle from '@/components/ThemeToggle';
import { fmtTime, money, norm, tagStyle } from '@/lib/format';
import { buildQuery, parseQuery, type DealKey, type ShopQuery, type SortKey } from '@/lib/shopQuery';
import { CONTACTS, PRIORITY_TAGS, SHOP_INFO, contactLink } from '@/lib/shopInfo';
import '@/app/shop.css';

export type ShopProduct = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  image_url: string | null;
  created_at: string;
  old_price: number | null;
  price_updated_at: string | null;
  tags: string[];
};

const CART_KEY = 'list-order-cart';
const NEW_DAYS = 7; // nhãn NEW chỉ hiện trong số ngày này kể từ lúc admin đăng
const PAGE_SIZE = 35;
const HERO_N = 4; // số sản phẩm mỗi khung "Mới lên kệ" / "Giảm giá"
// Màu riêng (2 sắc chuyển động) cho 4 tag ưu tiên trong menu
const PRIO_COLORS: Record<string, [string, string]> = {
  hg: ['#38bdf8', '#6366f1'],
  rg: ['#f43f5e', '#f59e0b'],
  mg: ['#22c55e', '#14b8a6'],
  pg: ['#a855f7', '#ec4899'],
  rd: ['#ef4444', '#d946ef'],
  mb: ['#67e8f9', '#64748b'],
};
// Ảnh logo của 4 dòng ưu tiên (đặt trong public/grades/)
const GRADE_IMG: Record<string, string> = {
  hg: '/grades/hg.webp',
  rg: '/grades/rg.webp',
  mg: '/grades/mg.webp',
  pg: '/grades/pg.webp',
  rd: '/grades/rd.webp',
  mb: '/grades/mb.webp',
};
const unit = (p: ShopProduct) => p.price;
// Giá vừa đổi: 'up' = tăng, 'down' = giảm, null = chưa đổi
const priceDir = (p: ShopProduct): 'up' | 'down' | null =>
  p.old_price == null || p.old_price === p.price ? null : p.price > p.old_price ? 'up' : 'down';

type CardProps = {
  p: ShopProduct;
  inCart: number;
  isNew: boolean;
  selTags: string[];
  onOpen: (p: ShopProduct) => void;
  onAdd: (p: ShopProduct) => void;
  onTag: (t: string) => void;
};

const ProductCard = memo(function ProductCard({ p, inCart, isNew, selTags, onOpen, onAdd, onTag }: CardProps) {
  const dir = priceDir(p);
  return (
    <article className="gh-card">
      {isNew && <span className="gh-ribbon">NEW</span>}
      <div className="gh-img">
        {p.image_url ? (
          <button type="button" className="gh-imgbtn" onClick={() => onOpen(p)} aria-label={'Xem chi tiết ' + p.name}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.image_url} alt={p.name} loading="lazy" decoding="async" />
          </button>
        ) : (
          <button type="button" className="gh-imgbtn" onClick={() => onOpen(p)}>Chưa có hình ảnh</button>
        )}
      </div>
      <div className="gh-pricebox">
        {dir && <div className="gh-old">{money(p.old_price as number)}</div>}
        <div className="gh-price">
          {money(unit(p))}
          {dir && <span className={`gh-dir ${dir}`}>{dir === 'up' ? 'tăng' : 'giảm'}</span>}
        </div>
      </div>
      <h3
        className="gh-name"
        role="button"
        tabIndex={0}
        onClick={() => onOpen(p)}
        onKeyDown={(e) => { if (e.key === 'Enter') onOpen(p); }}
      >
        {p.name}
      </h3>
      <div className="gh-tags">
        {p.tags.map((t) => (
          <button
            key={t}
            className={`gh-tag ${selTags.includes(t) ? 'on' : ''}`}
            style={tagStyle(t)}
            title="Lọc theo tag này"
            onClick={() => onTag(t)}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="gh-time">
        Đăng {fmtTime(p.created_at)}
        {dir && p.price_updated_at && <><br />Đổi giá {fmtTime(p.price_updated_at)}</>}
      </div>
      <button className="gh-add" onClick={() => onAdd(p)}>
        {inCart ? `Thêm nữa (${inCart})` : '+ Thêm vào giỏ'}
      </button>
    </article>
  );
});

function CartIcon() {
  return (
    <svg className="gh-ico" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="20" r="1.7" />
      <circle cx="18" cy="20" r="1.7" />
      <path d="M2 3h3l2.6 12.2a1 1 0 0 0 1 .8h9.3a1 1 0 0 0 1-.8L21 7H6" />
    </svg>
  );
}

export default function Shop({
  products,
  failed,
  tagList,
  initial,
}: {
  products: ShopProduct[];
  failed: boolean;
  tagList: { name: string; group: string | null }[];
  initial: ShopQuery;
}) {
  // ---------- giỏ hàng (lưu trong trình duyệt của khách) ----------
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartKey, setCartKey] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [detail, setDetail] = useState<ShopProduct | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string; cart: boolean } | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((text: string, withCart = false) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text, cart: withCart });
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);
  useEffect(() => () => { if (toastTimer.current) window.clearTimeout(toastTimer.current); }, []);

  // Cửa sổ chi tiết: Esc để đóng, khóa cuộn nền
  useEffect(() => {
    if (!detail) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDetail(null); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [detail]);

  // Menu: Esc để đóng, khóa cuộn nền
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [menuOpen]);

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

  const addToCart = useCallback((p: ShopProduct) => {
    setCart((c) => ({ ...c, [p.id]: (c[p.id] || 0) + 1 }));
    showToast(`Đã thêm "${p.name}" vào giỏ`, true);
  }, [showToast]);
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
    return `Chào shop, mình muốn hỏi mua:\n${rows.join('\n')}\nTổng tạm tính: ${money(total)}\n(Giá tạm tính, nhờ shop xác nhận lại giúp mình)`;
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

  async function shareProduct(p: ShopProduct) {
    const url = `${window.location.origin}/p/${p.slug}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: p.name, text: `${p.name} - ${money(p.price)}`, url });
        return;
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('Đã sao chép link sản phẩm');
    } catch {
      window.prompt('Sao chép link này để chia sẻ:', url);
    }
  }

  // ---------- bộ lọc (khởi tạo từ địa chỉ web) ----------
  const [search, setSearch] = useState(initial.q);
  const [selTags, setSelTags] = useState<string[]>(initial.tags);
  const [minP, setMinP] = useState(initial.min);
  const [maxP, setMaxP] = useState(initial.max);
  const [sort, setSort] = useState<SortKey>(initial.sort);
  const [deal, setDeal] = useState<DealKey>(initial.deal);
  const [page, setPage] = useState(initial.page);
  const [now] = useState(() => Date.now());

  // Giá trị "trễ một nhịp": ô nhập và nút tick phản hồi ngay, danh sách sản phẩm cập nhật sau
  const dSearch = useDeferredValue(search);
  const dMin = useDeferredValue(minP);
  const dMax = useDeferredValue(maxP);
  const dTags = useDeferredValue(selTags);
  const dSort = useDeferredValue(sort);
  const dDeal = useDeferredValue(deal);
  // Chuẩn hóa tên (bỏ dấu) một lần, không làm lại mỗi lần gõ phím
  const normNames = useMemo(() => new Map(products.map((p) => [p.id, norm(p.name)])), [products]);

  const isNew = (p: ShopProduct) => now - new Date(p.created_at).getTime() < NEW_DAYS * 86400000;

  // Toàn bộ tag của shop (lấy từ bảng tags) + tag đang gắn trên sản phẩm
  const allTags = useMemo(
    () => Array.from(new Set([...tagList.map((t) => t.name), ...products.flatMap((p) => p.tags)])).sort((a, b) => a.localeCompare(b, 'vi')),
    [tagList, products],
  );

  // 4 tag ưu tiên (HG, RG, MG, PG) mà shop có thật
  const catNames = useMemo(() => {
    const byNorm = new Map(allTags.map((t) => [norm(t), t]));
    const out: string[] = [];
    for (const w of PRIORITY_TAGS) {
      const t = byNorm.get(norm(w));
      if (t && !out.includes(t)) out.push(t);
    }
    return out;
  }, [allTags]);
  const catSet = useMemo(() => new Set(catNames), [catNames]);

  // Các tag còn lại: xếp theo tổng số sản phẩm (nhiều nhất trước)
  const otherTags = useMemo(() => {
    const total: Record<string, number> = {};
    for (const p of products) for (const t of p.tags) total[t] = (total[t] || 0) + 1;
    return allTags
      .filter((t) => !catSet.has(t))
      .sort((a, b) => (total[b] || 0) - (total[a] || 0) || a.localeCompare(b, 'vi'));
  }, [allTags, products, catSet]);

  const dealCount = useMemo(
    () => ({
      down: products.filter((p) => priceDir(p) === 'down').length,
      changed: products.filter((p) => priceDir(p) !== null).length,
    }),
    [products],
  );

  const base = useMemo(() => {
    const min = dMin === '' ? null : Number(dMin);
    const max = dMax === '' ? null : Number(dMax);
    const q = norm(dSearch.trim());
    return products.filter((p) => {
      const price = unit(p);
      if (q && !(normNames.get(p.id) ?? '').includes(q)) return false;
      if (min !== null && price < min) return false;
      if (max !== null && price > max) return false;
      if (dDeal === 'down' && priceDir(p) !== 'down') return false;
      if (dDeal === 'changed' && priceDir(p) === null) return false;
      return true;
    });
  }, [products, normNames, dSearch, dMin, dMax, dDeal]);

  // Chọn nhiều danh mục (HG, MG...) thì hiện sản phẩm thuộc MỘT TRONG các danh mục đó;
  // các tag khác đã chọn thì sản phẩm phải có ĐỦ tất cả.
  const filtered = useMemo(() => {
    const cats = dTags.filter((t) => catSet.has(t));
    const others = dTags.filter((t) => !catSet.has(t));
    const list = base.filter(
      (p) => (cats.length === 0 || cats.some((c) => p.tags.includes(c))) && others.every((t) => p.tags.includes(t)),
    );
    if (dSort === 'asc') list.sort((a, b) => unit(a) - unit(b));
    if (dSort === 'desc') list.sort((a, b) => unit(b) - unit(a));
    return list;
  }, [base, dTags, dSort, catSet]);

  // ---------- phân trang ----------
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

  // ---------- đồng bộ với địa chỉ web ----------
  const query: ShopQuery = { q: search, tags: selTags, min: minP, max: maxP, sort, deal, page: curPage };
  const qs = buildQuery(query);

  // Đổi bộ lọc thì về trang 1 (trừ khi vừa khôi phục từ nút Back của trình duyệt)
  const filterKey = JSON.stringify([search, selTags, minP, maxP, sort, deal]);
  const lastKey = useRef(filterKey);
  useEffect(() => {
    if (lastKey.current === filterKey) return;
    lastKey.current = filterKey;
    setPage(1);
  }, [filterKey]);

  useEffect(() => {
    if (window.location.search !== qs) window.history.replaceState(null, '', window.location.pathname + qs);
  }, [qs]);

  useEffect(() => {
    const onPop = () => {
      const q = parseQuery(new URLSearchParams(window.location.search));
      lastKey.current = JSON.stringify([q.q, q.tags, q.min, q.max, q.sort, q.deal]);
      setSearch(q.q); setSelTags(q.tags); setMinP(q.min); setMaxP(q.max); setSort(q.sort); setDeal(q.deal); setPage(q.page);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  function goPage(n: number) {
    const next = Math.min(Math.max(1, n), totalPages);
    if (next === curPage) return;
    window.history.pushState(null, '', window.location.pathname + buildQuery({ ...query, page: next }));
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Số sản phẩm còn lại nếu bấm thêm từng tag (0 thì làm mờ)
  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of filtered) for (const t of p.tags) counts[t] = (counts[t] || 0) + 1;
    return counts;
  }, [filtered]);

  const hasFilter = !!(search || selTags.length || minP || maxP || deal);
  const activeCount = selTags.length + (minP || maxP ? 1 : 0) + (deal ? 1 : 0);
  const priceLabel = minP && maxP ? `${money(+minP)} – ${money(+maxP)}` : minP ? `Từ ${money(+minP)}` : `Đến ${money(+maxP)}`;
  function clearFilters() {
    setSearch(''); setSelTags([]); setMinP(''); setMaxP(''); setSort('new'); setDeal('');
  }
  const toggleTag = useCallback(
    (t: string) => setSelTags((old) => (old.includes(t) ? old.filter((x) => x !== t) : [...old, t])),
    [],
  );

  // ---------- khu nổi bật đầu trang: tag nhiều sản phẩm nhất + mới lên kệ + giảm giá ----------
  const showHero = !hasFilter && curPage === 1 && products.length > 0;
  // Menu: số sản phẩm của 4 tag ưu tiên (chọn nhiều tag ưu tiên = hiện sản phẩm thuộc một trong các tag đó)
  const side = useMemo(() => {
    const cats = selTags.filter((t) => catSet.has(t));
    const others = selTags.filter((t) => !catSet.has(t));
    const hasOthers = (p: ShopProduct) => others.every((t) => p.tags.includes(t));
    const catCount: Record<string, number> = {};
    for (const p of base) if (hasOthers(p)) for (const c of catNames) if (p.tags.includes(c)) catCount[c] = (catCount[c] || 0) + 1;
    return { catCount, cats, others };
  }, [base, selTags, catNames, catSet]);
  const heroSale = useMemo(
    () =>
      products
        .filter((p) => priceDir(p) === 'down')
        .sort((a, b) => new Date(b.price_updated_at ?? 0).getTime() - new Date(a.price_updated_at ?? 0).getTime())
        .slice(0, HERO_N),
    [products],
  );
  // Không có hàng giảm giá thì khung "Mới lên kệ" chiếm cả chiều ngang và hiện nhiều sản phẩm hơn
  const heroNew = useMemo(
    () =>
      [...products]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, heroSale.length ? HERO_N : HERO_N * 2),
    [products, heroSale.length],
  );
  const heroItem = (p: ShopProduct) => (
    <button key={p.id} className="gh-hi" onClick={() => setDetail(p)} title={p.name}>
      <span className="gh-hi-img">
        {p.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.image_url} alt="" loading="lazy" decoding="async" />
        ) : (
          <span className="muted">Chưa có ảnh</span>
        )}
      </span>
      <span className="gh-hi-price">{money(unit(p))}</span>
      {priceDir(p) === 'down' && <span className="gh-hi-old">{money(p.old_price as number)}</span>}
      <span className="gh-hi-name">{p.name}</span>
    </button>
  );

  const info = SHOP_INFO;
  const hasInfo = !!(info.zalo || info.facebook || info.phone || info.address || info.hours || info.shipping || info.payment || CONTACTS.length);

  return (
    <div className="gh">
      <header className="gh-top">
        <div className="gh-stripe" />
        <div className="gh-top-inner">
          <div className="gh-brandwrap">
            <button className="gh-burger" aria-label="Mở menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
              {activeCount > 0 && <span className="badge">{activeCount}</span>}
            </button>
            <a className="gh-brand" href="/" aria-label="List Order">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="gh-logo" src="/logo.png" alt="" />
              <span className="gh-title">List Order</span>
            </a>
          </div>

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
            </div>
          </div>

          <div className="gh-right">
            <ThemeToggle />
            <AuthNav />
            <button className="gh-cartbtn" aria-label={count > 0 ? `Giỏ hàng (${count} món)` : 'Giỏ hàng'} onClick={() => setCartOpen(true)}>
              <CartIcon />
              {count > 0 && <span className="badge pop" key={count}>{count}</span>}
            </button>
          </div>
        </div>
      </header>

      {/* ---------- menu: lọc nâng cao + tag ---------- */}
      {menuOpen && (
        <>
          <div className="gh-menu-overlay" onClick={() => setMenuOpen(false)} />
          <aside className="gh-menu" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="gh-menu-head">
              <strong>Menu</strong>
              <button className="gh-menu-x" aria-label="Đóng menu" onClick={() => setMenuOpen(false)}>✕</button>
            </div>

            <div className="gh-menu-body">
              {catNames.length > 0 && (
                <section>
                  <h4>Dòng nổi bật</h4>
                  <div className="gh-prio">
                    {catNames.map((t, i) => {
                      const on = selTags.includes(t);
                      const n = side.catCount[t] || 0;
                      const [g1, g2] = PRIO_COLORS[norm(t)] || ['#60a5fa', '#a78bfa'];
                      return (
                        <button
                          key={t}
                          className={`gh-prio-btn ${on ? 'on' : ''}`}
                          style={{ '--g1': g1, '--g2': g2, '--d': `${i * 0.7}s` } as React.CSSProperties}
                          disabled={!on && n === 0}
                          aria-pressed={on}
                          aria-label={`${t}, ${n} sản phẩm`}
                          onClick={() => toggleTag(t)}
                        >
                          {GRADE_IMG[norm(t)] ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img className="gh-prio-img" src={GRADE_IMG[norm(t)]} alt={t} draggable={false} />
                          ) : (
                            <span className="gh-prio-txt">{t}</span>
                          )}
                          {on && <b className="gh-prio-ok">✓</b>}
                          <i className="gh-prio-n">{n} sản phẩm</i>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section>
                <h4>Tag khác</h4>
                <div className="gh-fbox">
                  {otherTags.length === 0 && <span className="muted">Shop chưa có tag nào.</span>}
                  {otherTags.map((t) => {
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
              </section>
              {(dealCount.changed > 0 || deal) && (
                <section>
                  <h4>Biến động giá</h4>
                  <div className="gh-fbox">
                    <button
                      className={`gh-chip ${deal === 'down' ? 'on' : ''}`}
                      style={{ '--h': 140, '--c': 'hsl(140 70% 42%)' } as React.CSSProperties}
                      disabled={deal !== 'down' && dealCount.down === 0}
                      aria-pressed={deal === 'down'}
                      onClick={() => setDeal(deal === 'down' ? '' : 'down')}
                    >
                      {deal === 'down' && '✓ '}Giá giảm<i>{dealCount.down}</i>
                    </button>
                    <button
                      className={`gh-chip ${deal === 'changed' ? 'on' : ''}`}
                      style={{ '--h': 22, '--c': 'hsl(22 70% 42%)' } as React.CSSProperties}
                      aria-pressed={deal === 'changed'}
                      onClick={() => setDeal(deal === 'changed' ? '' : 'changed')}
                    >
                      {deal === 'changed' && '✓ '}Có đổi giá<i>{dealCount.changed}</i>
                    </button>
                  </div>
                </section>
              )}
              <section>
                <h4>Khoảng giá</h4>
                <div className="gh-fcol">
                  <input type="number" min="0" placeholder="Từ (đ)" value={minP} onChange={(e) => setMinP(e.target.value)} />
                  <input type="number" min="0" placeholder="Đến (đ)" value={maxP} onChange={(e) => setMaxP(e.target.value)} />
                  <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sắp xếp">
                    <option value="new">Mới nhất</option>
                    <option value="asc">Giá tăng dần</option>
                    <option value="desc">Giá giảm dần</option>
                  </select>
                </div>
              </section>

              {selTags.length > 0 && (
                <div className="gh-hint">
                  Đang hiện sản phẩm có: {[side.cats.length ? side.cats.join(' hoặc ') : '', ...side.others].filter(Boolean).join(' + ')}
                </div>
              )}
            </div>

            <div className="gh-menu-foot">
              {hasFilter && <button className="gh-menu-clear" onClick={clearFilters}>Xóa bộ lọc</button>}
              <button className="gh-menu-done" onClick={() => setMenuOpen(false)}>Xem {filtered.length} kết quả</button>
            </div>
          </aside>
        </>
      )}

      <main className="gh-main">
        <div className="gh-content">
        {failed && (
          <div className="notice" style={{ marginBottom: 14 }}>
            Chưa tải được dữ liệu. Xem lỗi chi tiết trong terminal đang chạy <code>npm run dev</code>.
          </div>
        )}

        {showHero && (
          <section className="gh-hero" aria-label="Nổi bật">
            <div className={`gh-hero-main ${heroSale.length ? 'two' : ''}`}>
              <div className="gh-hp new">
                <div className="gh-hp-head">
                  <div>
                    <h2>NEW</h2>
                    <p>Mới cập nhật</p>
                  </div>
                  <button className="gh-hp-more" onClick={() => document.getElementById('gh-all')?.scrollIntoView({ behavior: 'smooth' })}>
                    Xem tất cả ›
                  </button>
                </div>
                <div className="gh-hp-items">{heroNew.map(heroItem)}</div>
              </div>

              {heroSale.length > 0 && (
                <div className="gh-hp sale">
                  <div className="gh-hp-head">
                    <div>
                      <h2>Giảm giá</h2>
                      <p>Mới cập nhật</p>
                    </div>
                    <button className="gh-hp-more" onClick={() => { setDeal('down'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                      Xem tất cả ›
                    </button>
                  </div>
                  <div className="gh-hp-items">{heroSale.map(heroItem)}</div>
                </div>
              )}
            </div>
          </section>
        )}

        {showHero && <h2 className="gh-all" id="gh-all">Tất cả sản phẩm</h2>}

        {hasFilter && (
          <div className="gh-active" aria-label="Bộ lọc đang bật">
            {search && (
              <button className="gh-ac" onClick={() => setSearch('')}>“{search}” <b>✕</b></button>
            )}
            {selTags.map((t) => (
              <button key={t} className="gh-ac tint" style={tagStyle(t)} onClick={() => toggleTag(t)}>{t} <b>✕</b></button>
            ))}
            {(minP || maxP) && (
              <button className="gh-ac" onClick={() => { setMinP(''); setMaxP(''); }}>{priceLabel} <b>✕</b></button>
            )}
            {deal && (
              <button className="gh-ac" onClick={() => setDeal('')}>{deal === 'down' ? 'Giá giảm' : 'Có đổi giá'} <b>✕</b></button>
            )}
            <button className="gh-clear" onClick={clearFilters}>Xóa tất cả</button>
          </div>
        )}

        <section className="gh-grid">
          {pageItems.map((p) => (
            <ProductCard
              key={p.id}
              p={p}
              inCart={cart[p.id] || 0}
              isNew={isNew(p)}
              selTags={selTags}
              onOpen={setDetail}
              onAdd={addToCart}
              onTag={toggleTag}
            />
          ))}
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
          <div className="gh-empty">
            <p className="muted">
              {products.length ? 'Không có sản phẩm nào khớp bộ lọc.' : 'Chưa có sản phẩm. Chủ cửa hàng có thể thêm sản phẩm trong trang quản trị.'}
            </p>
            {hasFilter && <button className="gh-btn" onClick={clearFilters}>Xóa bộ lọc</button>}
          </div>
        )}
        {!failed && (
          <p className="gh-foot-count">
            {filtered.length} / {products.length} mẫu{totalPages > 1 && <> · Trang {curPage}/{totalPages}</>}
          </p>
        )}
        </div>
      </main>

      <footer className="gh-footer">
        {hasInfo && (
          <div className="gh-foot-info">
            {(info.zalo || info.facebook || info.phone || CONTACTS.length > 0) && (
              <div>
                <h5>Liên hệ</h5>
                {info.zalo && <a href={info.zalo} target="_blank" rel="noopener noreferrer">Zalo</a>}
                {info.facebook && <a href={info.facebook} target="_blank" rel="noopener noreferrer">Facebook</a>}
                {info.phone && <a href={`tel:${info.phone.replace(/\s/g, '')}`}>{info.phone}</a>}
                {!info.zalo && !info.facebook && CONTACTS.map((c) => (
                  <a key={c.url} href={c.url} target="_blank" rel="noopener noreferrer">{c.label}</a>
                ))}
              </div>
            )}
            {(info.address || info.hours) && (
              <div>
                <h5>Cửa hàng</h5>
                {info.address && <p>{info.address}</p>}
                {info.hours && <p>Giờ làm việc: {info.hours}</p>}
              </div>
            )}
            {info.shipping && <div><h5>Giao hàng</h5><p>{info.shipping}</p></div>}
            {info.payment && <div><h5>Thanh toán</h5><p>{info.payment}</p></div>}
          </div>
        )}
        <p className="footer">© {new Date().getFullYear()} List Order · Build your universe.</p>
      </footer>

      {/* ---------- chi tiết sản phẩm ---------- */}
      {detail && (
        <div className="gh-lightbox" role="dialog" aria-modal="true" aria-label={detail.name} onClick={() => setDetail(null)}>
          <button className="gh-lb-close" aria-label="Đóng" onClick={() => setDetail(null)}>✕</button>
          <div className="gh-detail" onClick={(e) => e.stopPropagation()}>
            <div className="gh-detail-img">
              {detail.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={detail.image_url} alt={detail.name} />
              ) : (
                <span className="muted">Chưa có hình ảnh</span>
              )}
            </div>
            <div className="gh-detail-info">
              <h2>{detail.name}</h2>
              <div className="gh-pricebox gh-detail-price">
                {priceDir(detail) && <div className="gh-old">{money(detail.old_price as number)}</div>}
                <div className="gh-price">
                  {money(unit(detail))}
                  {priceDir(detail) && (
                    <span className={`gh-dir ${priceDir(detail)}`}>{priceDir(detail) === 'up' ? 'tăng' : 'giảm'}</span>
                  )}
                </div>
              </div>
              {detail.tags.length > 0 && (
                <div className="gh-tags">
                  {detail.tags.map((t) => (
                    <button
                      key={t}
                      className="gh-tag"
                      style={tagStyle(t)}
                      title="Xem các sản phẩm cùng tag"
                      onClick={() => { setSelTags([t]); setDetail(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              {detail.description ? (
                <p className="gh-detail-desc">{detail.description}</p>
              ) : (
                <p className="gh-detail-desc muted">Sản phẩm chưa có mô tả.</p>
              )}
              <ul className="gh-detail-meta">
                <li>Đăng {fmtTime(detail.created_at)}</li>
                {priceDir(detail) && detail.price_updated_at && (
                  <li>Đổi giá {fmtTime(detail.price_updated_at)}: {money(detail.old_price as number)} → {money(detail.price)}</li>
                )}
              </ul>
              <div className="gh-detail-actions">
                <button className="gh-add" onClick={() => addToCart(detail)}>
                  {cart[detail.id] ? `Thêm nữa (${cart[detail.id]})` : '+ Thêm vào giỏ'}
                </button>
                <button className="gh-share" onClick={() => shareProduct(detail)}>Chia sẻ</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------- giỏ hàng ---------- */}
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
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.image_url ? <img className="thumb" src={p.image_url} alt="" decoding="async" /> : <div className="thumb" />}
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
                <p className="cartnote">Giá có thể thay đổi, shop sẽ xác nhận lại trước khi chốt đơn.</p>
                {CONTACTS.length ? (
                  <div className="cartcontacts">
                    {CONTACTS.map((c, i) => (
                      <a
                        key={c.url}
                        className={`btn ${i > 0 ? 'secondary' : ''}`}
                        href={contactLink(c.url, orderText())}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={copyOrder}
                      >
                        {c.label}
                      </a>
                    ))}
                  </div>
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

      {/* nút giỏ hàng nổi trên điện thoại */}
      {count > 0 && !cartOpen && !detail && !menuOpen && (
        <button className="gh-fab" aria-label="Mở giỏ hàng" onClick={() => setCartOpen(true)}>
          <CartIcon /> {count} · {money(total)}
        </button>
      )}

      {toast && !menuOpen && (
        <div className="gh-toast" role="status" aria-live="polite" key={toast.id}>
          <span>{toast.text}</span>
          {toast.cart && <button onClick={() => { setCartOpen(true); setToast(null); }}>Xem giỏ</button>}
        </div>
      )}
    </div>
  );
}