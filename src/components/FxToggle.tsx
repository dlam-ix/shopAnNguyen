'use client';
import { useEffect, useState } from 'react';
import { FX_EVENT, FX_KEY, seasonIcon } from '@/components/SeasonFx';

/** Nút bật/tắt hiệu ứng rơi theo mùa (thay cho nút đổi sáng/tối). */
export default function FxToggle() {
  const [on, setOn] = useState(true);
  const [icon, setIcon] = useState('❄');

  useEffect(() => {
    try { setOn(localStorage.getItem(FX_KEY) !== '1'); } catch { /* bỏ qua */ }
    setIcon(seasonIcon());
  }, []);

  function toggle() {
    const next = !on;
    setOn(next);
    try { localStorage.setItem(FX_KEY, next ? '0' : '1'); } catch { /* bỏ qua */ }
    window.dispatchEvent(new Event(FX_EVENT));
  }

  return (
    <button
      type="button"
      className="themebtn"
      onClick={toggle}
      aria-pressed={on}
      aria-label={on ? 'Tắt hiệu ứng rơi' : 'Bật hiệu ứng rơi'}
      title={on ? 'Tắt hiệu ứng rơi' : 'Bật hiệu ứng rơi'}
      style={{ opacity: on ? 1 : 0.45 }}
    >
      {icon}
    </button>
  );
}
