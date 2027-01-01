'use client';

import { useEffect, useRef } from 'react';
import { animate } from 'motion/react';
import { money } from '@/lib/format';

// Số tiền "chạy" mượt từ giá trị cũ sang giá trị mới mỗi khi đổi (vd. tổng giỏ hàng khi tăng giảm số lượng)
export default function AnimatedMoney({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (from === value || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      if (ref.current) ref.current.textContent = money(value);
      return;
    }
    const controls = animate(from, value, {
      duration: 0.5,
      ease: 'easeOut',
      onUpdate: (v) => { if (ref.current) ref.current.textContent = money(Math.round(v)); },
    });
    return () => controls.stop();
  }, [value]);
  return <span ref={ref}>{money(value)}</span>;
}
