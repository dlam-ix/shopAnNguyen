'use client';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import AccountMenu from '@/components/AccountMenu';
import AnimatedMoney from '@/components/AnimatedMoney';
import FxToggle from '@/components/FxToggle';
import HeartIcon from '@/components/HeartIcon';
import { useWishlist } from '@/lib/useWishlist';
import ThemeToggle from '@/components/ThemeToggle';
import { getSupabase } from '@/lib/supabase';
import { fmtTime, money, norm, tagStyle } from '@/lib/format';
import { buildQuery, parseQuery, type DealKey, type ShopQuery, type SortKey } from '@/lib/shopQuery';
import { CONTACTS, PRIORITY_TAGS, SHOP_INFO } from '@/lib/shopInfo';
import { CHECKOUT_KEY, newOrderCode } from '@/lib/payment';
import '@/app/shop.css';
import '@/app/shop-extra.css';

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
  pinned_at?: string | null;
  tags: string[];
};

const CART_KEY = 'list-order-cart';
const GROUP_HUE: Record<string, number> = { 'Dòng sản phẩm': 215, Series: 265, 'Hãng': 28, Event: 335 };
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
  'rd/mrd': ['#ef4444', '#d946ef'],
  mb: ['#67e8f9', '#64748b'],
};
// Ảnh logo của 4 dòng ưu tiên (đặt trong public/grades/)
const GRADE_IMG: Record<string, string> = {
  hg: '/grades/hg.webp',
  rg: '/grades/rg.webp',
  mg: '/grades/mg.webp',
  pg: '/grades/pg.webp',
  rd: '/grades/rd.webp',
  'rd/mrd': '/grades/rd.webp',
  mb: '/grades/mb.webp',
};
// Hiệu ứng: ảnh mẫu bay từ thẻ (hoặc cửa sổ chi tiết) vào nút giỏ hàng, nút giỏ nảy lên
function flyToCart(pid: string) {
  try {
    if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const src =
      document.querySelector<HTMLImageElement>('.gh-lightbox .gh-detail-img img') ||
      document.querySelector<HTMLImageElement>(`[data-pid="${pid}"] .gh-img img`);
    const cart = document.querySelector<HTMLElement>('.gh-cartbtn');
    if (!cart) return;
    cart.animate?.(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: 0.6 }, { transform: 'scale(1)' }],
      { duration: 450, delay: src ? 520 : 0, easing: 'ease-out' },
    );
    if (!src) return;
    const a = src.getBoundingClientRect();
    const b = cart.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const size = Math.min(a.width, a.height, 120);
    const img = document.createElement('img');
    img.src = src.currentSrc || src.src;
    img.className = 'fly-img';
    img.style.cssText = `left:${a.left + a.width / 2 - size / 2}px;top:${a.top + a.height / 2 - size / 2}px;width:${size}px;height:${size}px`;
    document.body.appendChild(img);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2);
    const dy = b.top + b.height / 2 - (a.top + a.height / 2);
    const anim = img.animate(
      [
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${dx * 0.55}px,${dy * 0.55 - 60}px) scale(.55)`, opacity: 1, offset: 0.6 },
        { transform: `translate(${dx}px,${dy}px) scale(.12)`, opacity: 0.25 },
      ],
      { duration: 650, easing: 'cubic-bezier(.4,.1,.3,1)' },
    );
    anim.onfinish = () => img.remove();
    setTimeout(() => img.remove(), 1500);
  } catch { /* hiệu ứng lỗi thì bỏ qua, không ảnh hưởng thêm giỏ */ }
}
// Giá hiển thị trên thẻ sản phẩm / chi tiết / khung NEW-GIẢM GIÁ: bỏ chữ "đ" phía sau (giỏ hàng và thanh toán vẫn ghi đ)
const priceNum = (n: number) => money(n).replace(/đ$/, '');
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
  groupOf: Record<string, string>;
  wished: boolean;
  wishN: number;
  idx: number;
  onWish: (id: string) => void;
};

const TAG_RANK = ['Hãng', 'Dòng sản phẩm', 'Series'];
function sortTags(tags: string[], groupOf: Record<string, string>) {
  const rank = (t: string) => {
    const g = groupOf[t];
    if (!g) return 1000;
    const i = TAG_RANK.indexOf(g);
    return i >= 0 ? i : 100;
  };
  return [...tags].sort((a, b) => rank(a) - rank(b));
}

const ProductCard = memo(function ProductCard({ p, inCart, isNew, selTags, onOpen, onAdd, onTag, groupOf, wished, wishN, idx, onWish }: CardProps) {
  const dir = priceDir(p);
  // Motion: thẻ hiện dần khi cuộn tới, nhấc khi rê chuột, nghiêng 3D theo chuột, lún khi chạm
  const reduce = useReducedMotion();
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const srx = useSpring(rx, { stiffness: 260, damping: 22 });
  const sry = useSpring(ry, { stiffness: 260, damping: 22 });
  const tilt = (e: React.PointerEvent<HTMLElement>) => {
    if (reduce || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    ry.set(((e.clientX - r.left) / r.width - 0.5) * 7);
    rx.set(-((e.clientY - r.top) / r.height - 0.5) * 7);
  };
  const untilt = () => { rx.set(0); ry.set(0); };
  return (
    <motion.article
      className="gh-card"
      data-pid={p.id}
      style={{ rotateX: srx, rotateY: sry, transformPerspective: 800 }}
      onPointerMove={tilt}
      onPointerLeave={untilt}
      initial={reduce || idx < 16 ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -6% 0px' }}
      whileHover={reduce ? undefined : { y: -4 }}
      whileTap={{ scale: 0.985 }}
      transition={{ duration: 0.45, ease: [0.2, 0.7, 0.2, 1] }}
    >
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
      <div className="gh-pricerow">
        <div className="gh-pricebox">
          {dir && <div className="gh-old">{priceNum(p.old_price as number)}</div>}
          <div className="gh-price">
            {priceNum(unit(p))}
            {dir && <span className={`gh-dir ${dir}`}>{dir === 'up' ? 'tăng' : 'giảm'}</span>}
          </div>
        </div>
        <div className="gh-heartbox">
          {wishN > 0 && <motion.span key={wishN} className="gh-wcount" initial={{ scale: 1.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 16 }}>{wishN}</motion.span>}
          <motion.button
            type="button"
            whileTap={{ scale: 0.7 }}
            transition={{ type: 'spring', stiffness: 500, damping: 16 }}
            className={`gh-heart ${wished ? 'on' : ''}`}
            onClick={() => onWish(p.id)}
            aria-pressed={wished}
            aria-label={wished ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích'}
            title={wished ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích (để dành mua sau)'}
          >
            <HeartIcon filled={wished} size={22} />
          </motion.button>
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
        {sortTags(p.tags, groupOf).map((t) => (
          <button
            key={t}
            className={`gh-tag gh-tagp ${selTags.includes(t) ? 'on' : ''}`}
            data-g={groupOf[t] || 'other'}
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
    </motion.article>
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
  wishCounts = {},
}: {
  wishCounts?: Record<string, number>;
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
  const [detail, setDetail] = useState<ShopProduct | null>(null);
  const wish = useWishlist();
  // Số tim hiển thị = số từ server (lưu tạm tối đa 1 phút) + thay đổi của chính khách trong phiên này
  const [wishDelta, setWishDelta] = useState<Record<string, number>>({});
  const wishN = (id: string) => Math.max(0, (wishCounts[id] || 0) + (wishDelta[id] || 0));
  const toggleWish = (id: string) => {
    if (wish.loggedIn) setWishDelta((d) => ({ ...d, [id]: (d[id] || 0) + (wish.has.has(id) ? -1 : 1) }));
    wish.toggle(id);
  };
  // Mô tả không tải sẵn ở danh sách: lấy riêng khi khách mở chi tiết sản phẩm
  const [descs, setDescs] = useState<Record<string, string | null>>({});
  useEffect(() => {
    if (!detail || detail.id in descs) return;
    const id = detail.id;
    let alive = true;
    getSupabase()
      .from('products')
      .select('description')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setDescs((d) => ({ ...d, [id]: (data?.description as string | null) ?? null }));
      });
    return () => { alive = false; };
  }, [detail, descs]);
  const [menuOpen, setMenuOpen] = useState(false);
  // Phần ruột menu (rất nhiều tag) chỉ dựng sau khi khung menu đã trượt vào xong, để lúc trượt máy không phải làm việc nặng nên mượt
  const [menuBody, setMenuBody] = useState(false);
  useEffect(() => {
    if (!menuOpen) { setMenuBody(false); return; }
    const t = window.setTimeout(() => setMenuBody(true), 240);
    return () => window.clearTimeout(t);
  }, [menuOpen]);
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

  // Giỏ hàng: Esc để đóng, khóa cuộn nền (giống cửa sổ chi tiết và menu)
  useEffect(() => {
    if (!cartOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCartOpen(false); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [cartOpen]);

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
    flyToCart(p.id);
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
  // Lưu giỏ hiện tại rồi sang trang thanh toán (hiện QR)
  function goCheckout() {
    try {
      const items = lines.map((l) => ({ name: l.p.name, price: unit(l.p), qty: l.qty, image: l.p.image_url || '', slug: l.p.slug }));
      // Giỏ y hệt đơn đang có (khách quay lại giỏ rồi bấm mua lại) thì dùng lại MÃ CŨ, để không tạo đơn trùng
      const sig = (list: { name: string; price: number; qty: number }[]) =>
        list.map((i) => `${i.name}|${i.price}|${i.qty}`).sort().join(';');
      let code = newOrderCode();
      try {
        const old = JSON.parse(localStorage.getItem(CHECKOUT_KEY) || 'null');
        if (old && old.code && Array.isArray(old.items) && sig(old.items) === sig(items)) code = old.code;
      } catch { /* bỏ qua */ }
      localStorage.setItem(CHECKOUT_KEY, JSON.stringify({ code, total, items }));
    } catch { /* bỏ qua */ }
    window.location.assign('/checkout');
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
  const normNames = useMemo(() => new Map(products.map((p) => [p.id, norm(p.name + ' ' + p.tags.join(' '))])), [products]);

  // Gợi ý khi gõ vào ô tìm kiếm: tối đa 6 mẫu đã thêm, mẫu có tên bắt đầu bằng chữ đang gõ xếp trước
  const [sugOpen, setSugOpen] = useState(false);
  const [sugIdx, setSugIdx] = useState(-1);
  const suggestions = useMemo(() => {
    const words = norm(dSearch.trim()).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [] as ShopProduct[];
    const first = words[0];
    const out: { p: ShopProduct; score: number }[] = [];
    for (const p of products) {
      const hay = normNames.get(p.id) ?? '';
      if (!words.every((w) => hay.includes(w))) continue;
      const nm = norm(p.name);
      const score = nm.startsWith(first) ? 0 : nm.includes(' ' + first) ? 1 : nm.includes(first) ? 2 : 3;
      out.push({ p, score });
    }
    out.sort((x, y) => x.score - y.score);
    const list = out.slice(0, 6).map((x) => x.p);
    // đã gõ đúng hệt một tên thì khỏi gợi ý nữa
    if (list.length === 1 && norm(list[0].name) === norm(dSearch.trim())) return [] as ShopProduct[];
    return list;
  }, [products, normNames, dSearch]);
  const showSug = sugOpen && search.trim().length > 0 && suggestions.length > 0;
  function pickSug(p: ShopProduct) {
    setSearch(p.name);
    setSugOpen(false);
    setSugIdx(-1);
    (document.getElementById('gh-search-input') as HTMLInputElement | null)?.blur();
  }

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
      // tag RD đã gộp với MRD thành "RD/MRD" vẫn tính là RD
      const t = byNorm.get(norm(w)) || (norm(w) === 'rd' ? byNorm.get('rd/mrd') : undefined);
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

  // tên tag -> nhóm (để tô màu tag đồng bộ với menu)
  const groupOf = useMemo(() => {
    const m: Record<string, string> = {};
    for (const t of tagList) if (t.group) m[t.name] = t.group;
    return m;
  }, [tagList]);

  // Chia tag "khác" theo nhóm (Dòng sản phẩm / Series / Hãng / Event / ...) cho dễ tìm
  const otherGroups = useMemo(() => {
    const ORDER = ['Dòng sản phẩm', 'Series', 'Hãng']; // còn lại (Event, nhóm khác...) xếp sau, tag chưa có nhóm cuối cùng
    const groupOf = new Map(tagList.map((t) => [t.name, t.group || '']));
    const map = new Map<string, string[]>();
    for (const t of otherTags) {
      const g = groupOf.get(t) || '';
      map.set(g, [...(map.get(g) || []), t]);
    }
    const rank = (g: string) => (g === '' ? 999 : ORDER.includes(g) ? ORDER.indexOf(g) : ORDER.length);
    return Array.from(map.entries()).sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], 'vi'));
  }, [otherTags, tagList]);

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
    // Tìm từng chữ riêng: mỗi chữ khách gõ đều phải có trong tên (hoặc tag), không cần đứng cạnh nhau hay đúng thứ tự
    const words = norm(dSearch.trim()).split(/\s+/).filter(Boolean);
    const q = words.length > 0;
    return products.filter((p) => {
      const price = unit(p);
      if (q) {
        const hay = normNames.get(p.id) ?? '';
        if (!words.every((w) => hay.includes(w))) return false;
      }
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
    // Sắp mặc định (Mới nhất): sản phẩm admin ghim nổi lên đầu, ghim sau nằm trên ghim trước
    if (dSort === 'new') {
      const pin = (p: ShopProduct) => (p.pinned_at ? new Date(p.pinned_at).getTime() : 0);
      list.sort((a, b) => pin(b) - pin(a));
    }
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

  // Ô tìm kiếm: gợi ý đổi qua lại vài câu mẫu (sửa thẳng thuộc tính placeholder, không làm trang render lại). Đang gõ / đang bấm vào ô thì đứng yên.
  useEffect(() => {
    const el = document.getElementById('gh-search-input') as HTMLInputElement | null;
    if (!el || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const tips = ['Tìm Gundam / sản phẩm...', 'Thử gõ: hg', 'Thử gõ: mg verka', 'Thử gõ: 30mm', 'Thử gõ: rd', 'Thử gõ nhiều từ: hg gundam'];
    let i = 0;
    const t = window.setInterval(() => {
      if (document.activeElement === el || el.value) return;
      i = (i + 1) % tips.length;
      el.placeholder = tips[i];
    }, 3500);
    return () => { window.clearInterval(t); el.placeholder = tips[0]; };
  }, []);

  function goPage(n: number) {
    const next = Math.min(Math.max(1, n), totalPages);
    if (next === curPage) return;
    window.history.pushState(null, '', window.location.pathname + buildQuery({ ...query, page: next }));
    scrollAfterPage.current = true;
    setPage(next);
  }

  // Đổi trang: đợi trang mới hiện xong rồi mới cuộn lên đầu (cuộn trước thì điện thoại bị hủy giữa chừng vì trang đổi chiều cao)
  const scrollAfterPage = useRef(false);
  useEffect(() => {
    if (!scrollAfterPage.current) return;
    scrollAfterPage.current = false;
    const toTop = () => {
      window.scrollTo(0, 0);
      if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    };
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const timers: number[] = [];
    if (ios) {
      // Safari trên iPhone hay bỏ qua cuộn mượt khi trang đổi chiều cao: cuộn thẳng lên đầu rồi thử lại vài lần cho chắc
      const raf = requestAnimationFrame(toTop);
      for (const ms of [100, 350, 800]) timers.push(window.setTimeout(() => { if (window.scrollY > 2) toTop(); }, ms));
      return () => { cancelAnimationFrame(raf); timers.forEach(window.clearTimeout); };
    }
    timers.push(window.setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 30));
    // chốt lại nếu chưa cuộn tới đầu (cuộn bị ngắt)
    timers.push(window.setTimeout(() => { if (window.scrollY > 2) toTop(); }, 900));
    return () => timers.forEach(window.clearTimeout);
  }, [curPage]);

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
  // Bấm tag trên thẻ sản phẩm khi đang ở dưới trang: trượt mượt lên đầu trang rồi mới lọc (lọc xong trang ngắn lại sẽ bị giật thẳng lên đầu nếu lọc ngay)
  const tagFromCard = useCallback(
    (t: string) => {
      if (window.scrollY > 300 && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        window.setTimeout(() => toggleTag(t), 380);
      } else {
        toggleTag(t);
      }
    },
    [toggleTag],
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
      <span className="gh-hi-price">{priceNum(unit(p))}</span>
      {priceDir(p) === 'down' && <span className="gh-hi-old">{priceNum(p.old_price as number)}</span>}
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
                onSubmit={(e) => {
                  e.preventDefault();
                  if (showSug && sugIdx >= 0 && suggestions[sugIdx]) { pickSug(suggestions[sugIdx]); return; }
                  setSugOpen(false);
                  (document.activeElement as HTMLElement | null)?.blur();
                  window.scrollTo({ top: 0 });
                }}
              >
                <input
                  className="gh-search"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setSugOpen(true); setSugIdx(-1); }}
                  onFocus={() => setSugOpen(true)}
                  onBlur={() => setSugOpen(false)}
                  onKeyDown={(e) => {
                    if (!showSug) return;
                    if (e.key === 'ArrowDown') { e.preventDefault(); setSugIdx((i) => (i + 1) % suggestions.length); }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); setSugIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1)); }
                    else if (e.key === 'Escape') { setSugOpen(false); setSugIdx(-1); }
                  }}
                  id="gh-search-input"
                  placeholder="Tìm Gundam / sản phẩm..."
                  aria-label="Tìm sản phẩm"
                  autoComplete="off"
                  role="combobox"
                  aria-expanded={showSug}
                  aria-controls="gh-sug-list"
                />
                {search && (
                  <button type="button" className="gh-clearq" aria-label="Xóa từ khóa" onClick={() => { setSearch(''); setSugOpen(false); }}>✕</button>
                )}
                <button type="submit" className="gh-searchbtn">Tìm kiếm</button>
              </form>
              {showSug && (
                <ul className="gh-sug" id="gh-sug-list" role="listbox" onMouseDown={(e) => e.preventDefault()} onPointerDown={(e) => e.preventDefault()}>
                  {suggestions.map((p, i) => (
                    <li key={p.id} role="option" aria-selected={i === sugIdx}>
                      <button type="button" className={`gh-sug-item${i === sugIdx ? ' on' : ''}`} onClick={() => pickSug(p)} onMouseEnter={() => setSugIdx(i)}>
                        {p.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.image_url} alt="" width={40} height={40} loading="lazy" decoding="async" draggable={false} />
                        ) : (
                          <span className="gh-sug-noimg" aria-hidden="true" />
                        )}
                        <span className="gh-sug-name">{p.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="gh-right">
            <ThemeToggle />
            <FxToggle />
            <a className="gh-heartbtn" href="/wishlist" aria-label={`Wishlist (${wish.ids.length})`} title="Wishlist">
              <HeartIcon filled={wish.ids.length > 0} size={22} />
            </a>
            <AccountMenu />
            <button className="gh-cartbtn" aria-label={count > 0 ? `Giỏ hàng (${count} món)` : 'Giỏ hàng'} onClick={() => setCartOpen(true)}>
              <CartIcon />
              <AnimatePresence mode="popLayout" initial={false}>
                {count > 0 && (
                  <motion.span
                    className="badge"
                    key={count}
                    initial={{ y: -12, opacity: 0, scale: 0.6 }}
                    animate={{ y: 0, opacity: 1, scale: 1 }}
                    exit={{ y: 12, opacity: 0, scale: 0.6, transition: { duration: 0.09, ease: 'easeOut' } }}
                    transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                  >
                    {count}
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            key="menu-ov"
            className="gh-menu-overlay"
            onClick={() => setMenuOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.09 } }}
            transition={{ duration: 0.2 }}
          />
        )}
        {menuOpen && (
          <motion.aside
            key="menu-panel"
            className="gh-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%', transition: { duration: 0.09, ease: 'easeOut' } }}
            transition={{ type: 'spring', damping: 34, stiffness: 340 }}
          >
            <div className="gh-menu-head">
              <strong>Menu</strong>
              <button className="gh-menu-x" aria-label="Đóng menu" onClick={() => setMenuOpen(false)}>✕</button>
            </div>

            <div className="gh-menu-body">
              {menuBody && (
              <>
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
                {otherTags.length === 0 && <span className="muted">Shop chưa có tag nào.</span>}
                {otherGroups.map(([g, list]) => {
                  // chỉ hiện tag còn sản phẩm theo bộ lọc hiện tại (tag đang chọn luôn hiện)
                  const shownTags = list.filter((t) => selTags.includes(t) || (tagCounts[t] || 0) > 0);
                  if (!shownTags.length) return null;
                  return (
                    <div className="gh-tg" key={g || 'none'} data-g={GROUP_HUE[g] !== undefined ? g : 'other'}>
                      {otherGroups.length > 1 && <div className="gh-tg-h">{g || 'Khác'}</div>}
                      <div className="gh-pills">
                        {shownTags.map((t) => {
                          const on = selTags.includes(t);
                          return (
                            <button
                              key={t}
                              className={`gh-pill ${on ? 'on' : ''}`}
                              aria-pressed={on}
                              onClick={() => toggleTag(t)}
                            >
                              {on && <span className="gh-pill-ok">✓</span>}
                              <span className="gh-pill-t">{t}</span>
                              <em>{tagCounts[t] || 0}</em>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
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
                  <input type="number" onWheel={(e) => e.currentTarget.blur()} min="0" placeholder="Từ (đ)" value={minP} onChange={(e) => setMinP(e.target.value)} />
                  <input type="number" onWheel={(e) => e.currentTarget.blur()} min="0" placeholder="Đến (đ)" value={maxP} onChange={(e) => setMaxP(e.target.value)} />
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
              </>
              )}
            </div>

            <div className="gh-menu-foot">
              {hasFilter && <button className="gh-menu-clear" onClick={clearFilters}>Xóa bộ lọc</button>}
              <button className="gh-menu-done" onClick={() => setMenuOpen(false)}>Xem <motion.b key={filtered.length} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 24 }} style={{ display: 'inline-block' }}>{filtered.length}</motion.b> kết quả</button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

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
          {pageItems.map((p, i) => (
            <ProductCard
              key={p.id}
              p={p}
              inCart={cart[p.id] || 0}
              isNew={isNew(p)}
              selTags={selTags}
              onOpen={setDetail}
              onAdd={addToCart}
              onTag={tagFromCard}
              groupOf={groupOf}
              wished={wish.has.has(p.id)}
              wishN={wishN(p.id)}
              idx={i}
              onWish={toggleWish}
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
                {info.zalo && <a href={info.zalo} target="_blank" rel="noopener noreferrer">Nhóm Zalo báo hàng</a>}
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
      <AnimatePresence>
        {detail && (
        <motion.div
          key="detail"
          className="gh-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={detail.name}
          onClick={() => setDetail(null)}
          initial={false}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.09 } }}
        >
          <button className="gh-lb-close" aria-label="Đóng" onClick={() => setDetail(null)}>✕</button>
          <motion.div
            className="gh-detail"
            onClick={(e) => e.stopPropagation()}
            initial={false}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97, transition: { duration: 0.09, ease: 'easeOut' } }}
          >
            <div className="gh-detail-img">
              {detail.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={detail.image_url} alt={detail.name} decoding="async" />
              ) : (
                <span className="muted">Chưa có hình ảnh</span>
              )}
            </div>
            <div className="gh-detail-info">
              <h2>{detail.name}</h2>
              <div className="gh-pricerow gh-pricerow-d">
                <div className="gh-pricebox gh-detail-price">
                  {priceDir(detail) && <div className="gh-old">{priceNum(detail.old_price as number)}</div>}
                  <div className="gh-price">
                    {priceNum(unit(detail))}
                    {priceDir(detail) && (
                      <span className={`gh-dir ${priceDir(detail)}`}>{priceDir(detail) === 'up' ? 'tăng' : 'giảm'}</span>
                    )}
                  </div>
                </div>
                <div className="gh-heartbox">
                  {wishN(detail.id) > 0 && <motion.span key={wishN(detail.id)} className="gh-wcount" initial={{ scale: 1.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 16 }}>{wishN(detail.id)}</motion.span>}
                  <button
                    type="button"
                    className={`gh-heart ${wish.has.has(detail.id) ? 'on' : ''}`}
                    onClick={() => toggleWish(detail.id)}
                    aria-pressed={wish.has.has(detail.id)}
                    aria-label={wish.has.has(detail.id) ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích'}
                    title={wish.has.has(detail.id) ? 'Bỏ khỏi yêu thích' : 'Thêm vào yêu thích (để dành mua sau)'}
                  >
                    <HeartIcon filled={wish.has.has(detail.id)} size={26} />
                  </button>
                </div>
              </div>
              {detail.tags.length > 0 && (
                <div className="gh-tags">
                  {sortTags(detail.tags, groupOf).map((t) => (
                    <button
                      key={t}
                      className="gh-tag gh-tagp"
                      data-g={groupOf[t] || 'other'}
                      title="Xem các sản phẩm cùng tag"
                      onClick={() => { setSelTags([t]); setDetail(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              {(descs[detail.id] ?? detail.description)?.trim() && <p className="gh-detail-desc">{descs[detail.id] ?? detail.description}</p>}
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
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>

      {/* ---------- giỏ hàng ---------- */}
      <AnimatePresence>
        {cartOpen && (
          <motion.div
            key="cart-ov"
            className="overlay"
            onClick={() => setCartOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.09 } }}
            transition={{ duration: 0.2 }}
          />
        )}
        {cartOpen && (
          <motion.aside
            key="cart-panel"
            className="drawer"
            role="dialog"
            aria-label="Giỏ hàng"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%', transition: { duration: 0.09, ease: 'easeOut' } }}
            transition={{ type: 'spring', damping: 34, stiffness: 340 }}
          >
            <div className="between">
              <h2 style={{ margin: 0 }}>Giỏ hàng</h2>
              <button className="btn secondary" onClick={() => setCartOpen(false)}>Đóng</button>
            </div>

            {!lines.length ? null : (
              <>
                <div className="cartlist">
                  <AnimatePresence initial={false} mode="popLayout">
                  {lines.map(({ p, qty }) => (
                    <motion.div
                      className="cartitem"
                      key={p.id}
                      layout
                      initial={{ opacity: 0, x: 40 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 60, transition: { duration: 0.09, ease: 'easeOut' } }}
                      transition={{ type: 'spring', damping: 30, stiffness: 340 }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.image_url ? <img className="thumb" src={p.image_url} alt="" decoding="async" /> : <div className="thumb" />}
                      <div className="grow">
                        <strong>{p.name}</strong>
                        <div className="muted">{money(unit(p))} × {qty} = <b>{money(unit(p) * qty)}</b></div>
                      </div>
                      <div className="qty">
                        <button aria-label="Giảm" onClick={() => setQty(p, qty - 1)}>−</button>
                        <motion.span key={qty} initial={{ scale: 1.5 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }} style={{ display: 'inline-block' }}>{qty}</motion.span>
                        <button aria-label="Tăng" onClick={() => setQty(p, qty + 1)}>+</button>
                      </div>
                      <button className="linkbtn" aria-label={'Bỏ ' + p.name} onClick={() => setQty(p, 0)}>✕</button>
                    </motion.div>
                  ))}
                  </AnimatePresence>
                </div>
                <div className="cartfoot">
                  <div className="carttotal between">
                    <span>Tạm tính</span>
                    <strong><AnimatedMoney value={total} /></strong>
                  </div>
                  <button className="btn cart-buy" style={{ width: '100%' }} onClick={goCheckout}>
                    Mua hàng
                  </button>
                  <button className="linkbtn" style={{ marginTop: 12 }} onClick={() => setCart({})}>Xóa toàn bộ giỏ</button>
                </div>
              </>
            )}
          </motion.aside>
        )}
      </AnimatePresence>

      {/* nút giỏ hàng nổi trên điện thoại */}
      <AnimatePresence>
        {count > 0 && !cartOpen && !detail && !menuOpen && (
          <motion.button
            key="fab"
            className="gh-fab"
            aria-label="Mở giỏ hàng"
            onClick={() => setCartOpen(true)}
            initial={{ opacity: 0, y: 40, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.8, transition: { duration: 0.09, ease: 'easeOut' } }}
            whileTap={{ scale: 0.93 }}
            transition={{ type: 'spring', stiffness: 380, damping: 26 }}
          >
            <CartIcon /> {count} · {money(total)}
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && !menuOpen && (
          <motion.div
            className="gh-toast"
            role="status"
            aria-live="polite"
            key={toast.id}
            initial={{ opacity: 0, y: 24, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: 24, x: '-50%', transition: { duration: 0.09, ease: 'easeOut' } }}
            transition={{ type: 'spring', damping: 26, stiffness: 360 }}
          >
            <span>{toast.text}</span>
            {toast.cart && <button onClick={() => { setCartOpen(true); setToast(null); }}>Xem giỏ</button>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}