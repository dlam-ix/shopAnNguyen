'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Hiệu ứng theo mùa, tự đổi theo tháng:
 *  - Tháng 12, 1  : tuyết rơi (Giáng sinh / Tết dương)
 *  - Tháng 2, 3, 4: cánh hoa anh đào / hoa đào
 *  - Tháng 5 - 8  : đom đóm lấp lánh
 *  - Tháng 9 - 11 : lá thu rơi
 * Nằm phía sau nội dung, không chặn bấm chuột, tự tắt khi máy bật "giảm chuyển động".
 * Muốn ép một mùa để xem thử: mở web với ?fx=snow | sakura | firefly | leaf | off
 */
type Kind = 'snow' | 'sakura' | 'firefly' | 'leaf';

export const FX_KEY = 'fx-off';
export const FX_EVENT = 'fx-change';

export function seasonIcon(): string {
  return { snow: '❄', sakura: '🌸', firefly: '✨', leaf: '🍂' }[seasonOf()];
}

function seasonOf(date = new Date()): Kind {
  const m = date.getMonth() + 1;
  if (m === 12 || m === 1) return 'snow';
  if (m >= 2 && m <= 4) return 'sakura';
  if (m >= 5 && m <= 8) return 'firefly';
  return 'leaf';
}

type P = { x: number; y: number; r: number; vx: number; vy: number; ph: number; sp: number; rot: number; vr: number; a: number };

export default function SeasonFx() {
  const ref = useRef<HTMLCanvasElement>(null);
  const path = usePathname();
  const skip = path.startsWith('/admin') || path.startsWith('/checkout');
  // Khách bấm nút trên menu để tắt/bật hiệu ứng (nhớ trong trình duyệt)
  const [on, setOn] = useState(true);
  useEffect(() => {
    const read = () => { try { setOn(localStorage.getItem(FX_KEY) !== '1'); } catch { setOn(true); } };
    read();
    window.addEventListener(FX_EVENT, read);
    return () => window.removeEventListener(FX_EVENT, read);
  }, []);

  useEffect(() => {
    if (skip || !on) return;
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const forced = new URLSearchParams(location.search).get('fx');
    if (forced === 'off') return;
    const kind: Kind = forced === 'snow' || forced === 'sakura' || forced === 'firefly' || forced === 'leaf' ? forced : seasonOf();

    let w = 0, h = 0, raf = 0, last = 0;
    const small = window.innerWidth < 700;
    // điện thoại: vẽ độ phân giải thường, ít hạt hơn và 30 khung hình/giây cho nhẹ máy
    const dpr = small ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const count = (kind === 'firefly' ? 26 : 44) * (small ? 0.4 : 1);

    const resize = () => {
      w = window.innerWidth; h = window.innerHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const make = (initial: boolean): P => {
      const r = kind === 'snow' ? rnd(1.2, 3.6) : kind === 'firefly' ? rnd(1.2, 2.6) : rnd(4, 8);
      return {
        x: rnd(0, w),
        y: initial ? rnd(0, h) : (kind === 'firefly' ? rnd(0, h) : rnd(-30, -5)),
        r,
        vx: kind === 'firefly' ? rnd(-12, 12) : rnd(-14, 14),
        vy: kind === 'snow' ? rnd(25, 60) : kind === 'firefly' ? rnd(-10, 10) : rnd(22, 48),
        ph: rnd(0, Math.PI * 2),
        sp: rnd(0.6, 1.6),
        rot: rnd(0, Math.PI * 2),
        vr: rnd(-1.6, 1.6),
        a: rnd(0.35, 0.9),
      };
    };
    const ps: P[] = Array.from({ length: Math.round(count) }, () => make(true));

    const LEAF = ['#e08a2c', '#c9602a', '#d9a13b', '#a8462a'];
    const draw = (p: P, t: number) => {
      if (kind === 'snow') {
        ctx.globalAlpha = p.a;
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
      } else if (kind === 'firefly') {
        const tw = 0.5 + 0.5 * Math.sin(t * p.sp * 2 + p.ph);
        ctx.globalAlpha = p.a * tw;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5);
        g.addColorStop(0, 'rgba(255,240,150,1)'); g.addColorStop(1, 'rgba(255,240,150,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 5, 0, 6.2832); ctx.fill();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = p.a;
        ctx.fillStyle = kind === 'sakura' ? (p.r > 6 ? '#ffc4d8' : '#ffb0c8') : LEAF[Math.floor(p.ph * 10) % LEAF.length];
        ctx.beginPath();
        if (kind === 'sakura') ctx.ellipse(0, 0, p.r, p.r * 0.6, 0, 0, 6.2832);
        else ctx.ellipse(0, 0, p.r * 1.1, p.r * 0.55, 0.5, 0, 6.2832);
        ctx.fill();
        ctx.restore();
      }
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (small && last && now - last < 30) return;
      const dt = Math.min((now - (last || now)) / 1000, 0.05);
      last = now;
      const t = now / 1000;
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        p.x += (p.vx + Math.sin(t * p.sp + p.ph) * 18) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        const out = kind === 'firefly' ? false : p.y > h + 20;
        if (out || p.x < -30 || p.x > w + 30) { ps[i] = make(false); if (kind !== 'firefly') ps[i].y = -10; if (p.x < -30 || p.x > w + 30) ps[i].x = rnd(0, w); }
        if (kind === 'firefly') { if (p.y < -20) p.y = h + 10; if (p.y > h + 20) p.y = -10; }
        draw(p, t);
      }
      ctx.globalAlpha = 1;
    };

    const onVis = () => {
      if (document.hidden) { cancelAnimationFrame(raf); last = 0; }
      else raf = requestAnimationFrame(tick);
    };
    document.addEventListener('visibilitychange', onVis);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [skip, on]);

  if (skip || !on) return null;
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 5 }}
    />
  );
}