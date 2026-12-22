'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { getSupabase } from '@/lib/supabase';
import { useProfile } from '@/lib/useProfile';

const NAV = [
  { href: '/admin', label: 'Tổng quan', exact: true },
  { href: '/admin/orders', label: 'Đơn hàng' },
  { href: '/admin/products', label: 'Sản phẩm' },
  { href: '/admin/tags', label: 'Hashtag' },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const p = useProfile();
  const pathname = usePathname();

  // Admin luôn giao diện tối; rời admin thì trả lại lựa chọn của người dùng
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    return () => {
      let t: string | null = null;
      try { t = localStorage.getItem('theme'); } catch { /* bỏ qua */ }
      document.documentElement.setAttribute('data-theme', t === 'light' ? 'light' : 'dark');
    };
  }, []);

  useEffect(() => {
    if (!p.loading && !p.email) window.location.href = '/login';
  }, [p.loading, p.email]);

  async function signOut() {
    await getSupabase().auth.signOut();
    window.location.href = '/login';
  }

  if (p.loading || !p.email) return <main className="shell">Đang kiểm tra quyền truy cập...</main>;

  if (p.role !== 'admin') {
    return (
      <main className="shell">
        <div className="notice">
          Tài khoản <strong>{p.email}</strong> chưa được cấp quyền quản trị.
          {p.error && <> Lỗi khi đọc hồ sơ: {p.error}</>}
          <div className="row" style={{ marginTop: 12 }}>
            <a className="btn secondary" href="/">Về cửa hàng</a>
            <button className="btn secondary" onClick={signOut}>Đăng xuất</button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="ad">
      <header className="ad-top">
        <Link className="ad-brand" href="/admin">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="ad-logo" src="/logo.png" alt="" />
          <span>List Order</span>
          <small>Admin</small>
        </Link>
        <div className="ad-top-r">
          <button className="btn secondary sm" onClick={signOut}>Đăng xuất</button>
        </div>
      </header>
      <div className="ad-body">
        <nav className="ad-nav">
          {NAV.map((n) => {
            const on = n.exact ? pathname === n.href : pathname.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} className={on ? 'on' : ''}>
                {n.label}
              </Link>
            );
          })}
          <Link href="/">Xem cửa hàng ↗</Link>
        </nav>
        <section className="ad-main">{children}</section>
      </div>
    </div>
  );
}