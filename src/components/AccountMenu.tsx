'use client';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { useProfile } from '@/lib/useProfile';

/** Nút avatar nhỏ cạnh ô tìm kiếm: bấm ra menu Đăng nhập / Quản trị / Đăng xuất. */
export default function AccountMenu() {
  const p = useProfile();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const loggedIn = !p.loading && !!p.email;
  const shown = p.name || (p.role === 'admin' ? 'Admin' : (p.email || '').split('@')[0]);
  const initial = (shown || '?').trim().charAt(0).toUpperCase();

  async function signOut() {
    await getSupabase().auth.signOut();
    window.location.href = '/';
  }

  return (
    <div className="acc" ref={box}>
      <button
        type="button"
        className={`acc-btn ${loggedIn ? 'in' : ''}`}
        aria-label={loggedIn ? `Tài khoản ${shown}` : 'Đăng nhập'}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {loggedIn ? (
          <span className="acc-init">{initial}</span>
        ) : (
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" />
          </svg>
        )}
      </button>
      {open && (
        <div className="acc-pop" role="menu">
          {loggedIn ? (
            <>
              <div className="acc-name" title={p.email || ''}>{shown}</div>
              <a role="menuitem" href="/profile">Đơn hàng của tôi</a>
              <a role="menuitem" href="/wishlist">Wishlist</a>
              {p.role === 'admin' && <a role="menuitem" href="/admin">Quản trị</a>}
              <button type="button" role="menuitem" onClick={signOut}>Đăng xuất</button>
            </>
          ) : (
            <a role="menuitem" href="/account">Đăng nhập / Đăng ký</a>
          )}
        </div>
      )}
    </div>
  );
}