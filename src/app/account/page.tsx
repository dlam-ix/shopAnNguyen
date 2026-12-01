'use client';
import { useState } from 'react';
import { getSupabase } from '@/lib/supabase';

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
    <main className="shell" style={{ maxWidth: 480 }}>
      <a href="/">← List Order</a>
      <div className="panel" style={{ padding: 26, marginTop: 45 }}>
        <h1>{mode === 'in' ? 'Đăng nhập' : 'Tạo tài khoản'}</h1>
        <form onSubmit={submit}>
          {mode === 'up' && (
            <div className="field">
              <label>Họ tên</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
          )}
          <div className="field">
            <label>Email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label>Mật khẩu</label>
            <input type="password" minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {msg && <p className="notice">{msg}</p>}
          <button className="btn" disabled={busy}>
            {busy ? 'Đang xử lý...' : mode === 'in' ? 'Đăng nhập' : 'Đăng ký'}
          </button>
        </form>
        <p className="muted" style={{ marginTop: 16 }}>
          {mode === 'in' ? 'Chưa có tài khoản? ' : 'Đã có tài khoản? '}
          <button className="linkbtn blue" onClick={() => { setMsg(''); setMode(mode === 'in' ? 'up' : 'in'); }}>
            {mode === 'in' ? 'Đăng ký' : 'Đăng nhập'}
          </button>
        </p>
      </div>
    </main>
  );
}
