'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll } from 'motion/react';

// Hiệu ứng toàn web khách (không chạy ở /admin): thanh tiến độ cuộn, nút lên đầu trang,
// gợn sóng khi bấm nút, thanh đầu trang đổi bóng khi cuộn. Máy bật "giảm chuyển động" thì không chạy.
const RIPPLE = '.gh-add,.btn,.pay-btn,.gh-searchbtn,.wl-btn,.pf-btn,.gh-menu-done,.gh-btn,.gh-pill,.gh-prio-btn,.gh-menu-x,.gh-menu-clear';

export default function MotionFx() {
  const path = usePathname() || '';
  const off = path.startsWith('/admin');
  const reduce = useReducedMotion();
  const { scrollY, scrollYProgress } = useScroll();
  const scaleX = scrollYProgress; // bám thẳng vào vị trí cuộn, không qua lò xo để đỡ tốn xử lý lúc lăn chuột
  const [showTop, setShowTop] = useState(false);

  useMotionValueEvent(scrollY, 'change', (y) => {
    const s = y > 700;
    setShowTop((p) => (p === s ? p : s));
    // gắn lên thẻ <html> (đã có suppressHydrationWarning) chứ không gắn thẳng vào thanh đầu trang, tránh lỗi hydration
    document.documentElement.toggleAttribute('data-scrolled', y > 8);
  });

  // Lúc đang lăn chuột: gắn data-scrolling lên <html> (CSS sẽ tạm tắt hover/blur cho đỡ giật), ngừng lăn 150ms thì bỏ
  useEffect(() => {
    if (off) return;
    const root = document.documentElement;
    let t: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      if (!root.hasAttribute('data-scrolling')) root.setAttribute('data-scrolling', '');
      clearTimeout(t);
      t = setTimeout(() => root.removeAttribute('data-scrolling'), 150);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); clearTimeout(t); root.removeAttribute('data-scrolling'); };
  }, [off]);

  useEffect(() => {
    if (off || reduce) return;
    const onDown = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.(RIPPLE) as HTMLElement | null;
      if (!el || (el as HTMLButtonElement).disabled) return;
      const r = el.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 2;
      const s = document.createElement('span');
      s.className = 'm-ripple';
      s.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
      el.appendChild(s);
      setTimeout(() => s.remove(), 650);
    };
    document.addEventListener('pointerdown', onDown, { passive: true });
    // vệt sáng theo con trỏ chuột trên thẻ sản phẩm (chỉ máy có chuột)
    const canHover = window.matchMedia?.('(hover: hover)').matches;
    let spot: HTMLElement | null = null;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const card = (e.target as HTMLElement | null)?.closest?.('.gh-card') as HTMLElement | null;
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
      spot = card;
    };
    if (canHover) document.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointermove', onMove);
      spot = null;
    };
  }, [off, reduce]);

  if (off || reduce) return null;
  return (
    <>
      <motion.div className="m-progress" style={{ scaleX }} aria-hidden="true" />
      <AnimatePresence>
        {showTop && (
          <motion.button
            key="top"
            type="button"
            className="m-top"
            aria-label="Lên đầu trang"
            initial={{ opacity: 0, y: 20, scale: 0.7 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.7, transition: { duration: 0.09, ease: 'easeOut' } }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 400, damping: 26 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            ↑
          </motion.button>
        )}
      </AnimatePresence>
    </>
  );
}