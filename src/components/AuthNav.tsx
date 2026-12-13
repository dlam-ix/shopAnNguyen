'use client';
import { getSupabase } from '@/lib/supabase';
import { useProfile } from '@/lib/useProfile';

export default function AuthNav() {
  const p = useProfile();

  if (p.loading || !p.email) return <a href="/account">Đăng nhập</a>;

  async function signOut() {
    await getSupabase().auth.signOut();
    window.location.href = '/';
  }

  // Tên hiển thị: tên đã lưu > "Admin" (nếu là quản trị) > phần trước @ của email
  const shown = p.name || (p.role === 'admin' ? 'Admin' : p.email.split('@')[0]);

  return (
    <>
      {p.role === 'admin' && <a href="/admin">Quản trị</a>}
      <span className="navuser" title={p.email}>{shown}</span>
      <button className="linkbtn" onClick={signOut}>Đăng xuất</button>
    </>
  );
}