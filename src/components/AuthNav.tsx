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

  return (
    <>
      {p.role === 'admin' && <a href="/admin">Quản trị</a>}
      <span className="navuser">{p.email}</span>
      <button className="linkbtn" onClick={signOut}>Đăng xuất</button>
    </>
  );
}
