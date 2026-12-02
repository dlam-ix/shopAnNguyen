'use client';
import { useEffect, useState } from 'react';

/** Nút đổi giao diện sáng/tối. Lựa chọn được nhớ trong trình duyệt của người dùng. */
export default function ThemeToggle() {
  const [theme, setTheme] = useState<'light' | 'dark' | null>(null);

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  }, []);

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch { /* bỏ qua */ }
    setTheme(next);
  }

  return (
    <button
      type="button"
      className="themebtn"
      onClick={toggle}
      aria-label="Đổi giao diện sáng/tối"
      title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
    >
      {theme === 'dark' ? '☀' : '☾'}
    </button>
  );
}
