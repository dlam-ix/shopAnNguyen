'use client';
import { useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import ThemeToggle from '@/components/ThemeToggle';

export default function Account() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      const s = getSupabase();
      if (mode === 'up') {
        const { data, error } = await s.auth.signUp({
          email,
          password,
          options: { data: { full_name: name.trim() } },
        });
        if (error) throw error;
        if (!data.session) {
          setMsg('Đã đăng ký. Hãy kiểm tra email để xác nhận tài khoản rồi đăng nhập.');
          setMode('in');
          return;
        }
      } else {
        const { error } = await s.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      window.location.href = '/';
    } catch (e: any) {
      setMsg(e.message || 'Có lỗi xảy ra');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth-bar">
        <a href="/">← List Order</a>
        <ThemeToggle />
      </div>
      <div className="auth-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="auth-logo" src="/logo.png" alt="List Order" />
        <h1>{mode === 'in' ? 'Đăng nhập' : 'Tạo tài khoản'}</h1>
        <p className="auth-sub">{mode === 'in' ? 'Chào mừng bạn quay lại.' : 'Tạo tài khoản mới để bắt đầu.'}</p>
        <form onSubmit={submit}>
          {mode === 'up' && (
            <div className="field">
              <label>Họ tên</label>
              <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
          )}
          <div className="field">
            <label>Email</label>
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label>Mật khẩu</label>
            <input
              type="password"
              minLength={6}
              required
              autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {msg && <p className="notice">{msg}</p>}
          <button className="btn" disabled={busy}>
            {busy ? 'Đang xử lý...' : mode === 'in' ? 'Đăng nhập' : 'Đăng ký'}
          </button>
        </form>
        <p className="auth-foot">
          {mode === 'in' ? 'Chưa có tài khoản? ' : 'Đã có tài khoản? '}
          <button className="linkbtn blue" onClick={() => { setMsg(''); setMode(mode === 'in' ? 'up' : 'in'); }}>
            {mode === 'in' ? 'Đăng ký' : 'Đăng nhập'}
          </button>
        </p>
      </div>
    </main>
  );
}
