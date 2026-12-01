'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { getSupabase } from '@/lib/supabase';
import { useProfile } from '@/lib/useProfile';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const p = useProfile();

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
    <>
      <header className="topbar">
        <Link className="brand" href="/admin">LIST ORDER · ADMIN</Link>
        <button className="btn secondary" onClick={signOut}>Đăng xuất</button>
      </header>
      <main className="shell adminlayout">
        <aside className="sidebar">
          <Link href="/admin">Tổng quan</Link>
          <Link href="/admin/products">Sản phẩm</Link>
          <Link href="/admin/tags">Hashtag</Link>
          <Link href="/">Xem cửa hàng ↗</Link>
        </aside>
        <section>{children}</section>
      </main>
    </>
  );
}