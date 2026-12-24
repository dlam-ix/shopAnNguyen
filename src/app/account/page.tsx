'use client';
import { useState } from 'react';
import { getSupabase } from '@/lib/supabase';

// Dịch các lỗi hay gặp sang tiếng Việt cho dễ hiểu
function viText(m?: string) {
  const t = m || '';
  if (/invalid login/i.test(t)) return 'Sai email hoặc mật khẩu.';
  if (/already registered|already been registered/i.test(t)) return 'Email này đã đăng ký, hãy đăng nhập.';
  if (/at least 6|weak/i.test(t)) return 'Mật khẩu cần ít nhất 6 ký tự.';
  if (/rate limit|too many/i.test(t)) return 'Thử quá nhiều lần, hãy đợi vài phút rồi thử lại.';
  if (/confirm/i.test(t)) return 'Tài khoản chưa xác nhận email.';
  return t || 'Có lỗi xảy ra';
}

// Chuẩn hóa link Facebook khách nhập; trả về null nếu không phải link Facebook/Messenger
function cleanFb(raw: string): string | null {
  let v = raw.trim();
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v.replace(/^\/+/, '');
  try {
    const u = new URL(v);
    const h = u.hostname.toLowerCase().replace(/^(www\.|m\.|mbasic\.|web\.)/, '');
    if (!['facebook.com', 'fb.com', 'fb.me', 'messenger.com', 'm.me'].includes(h)) return null;
    if (u.pathname.length <= 1 && !u.search) return null; // chỉ có tên miền, chưa có trang cá nhân
    return u.toString().slice(0, 300);
  } catch {
    return null;
  }
}

export default function Account() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [fb, setFb] = useState('');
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
        const facebook = cleanFb(fb);
        if (!facebook) {
          setMsg('Link Facebook chưa đúng. Hãy dán link trang cá nhân, ví dụ: facebook.com/ten.cua.ban');
          return;
        }
        const { data, error } = await s.auth.signUp({
          email,
          password,
          options: { data: { full_name: name.trim(), facebook } },
        });
        if (error) throw error;
        if (!data.session) {
          // Nếu Supabase đã tắt "Confirm email" thì đăng nhập luôn được; còn bật thì báo cần xác nhận
          const r = await s.auth.signInWithPassword({ email, password });
          if (r.error) {
            setMsg(/confirm/i.test(r.error.message)
              ? 'Tài khoản đã tạo nhưng Supabase đang bắt xác nhận email. Chủ shop cần tắt "Confirm email" trong Supabase.'
              : viText(r.error.message));
            setMode('in');
            return;
          }
        }
      } else {
        const { error } = await s.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      window.location.href = '/';
    } catch (e: any) {
      setMsg(viText(e.message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth-bar">
        <a href="/">← List Order</a>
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
          {mode === 'up' && (
            <div className="field">
              <label>Link Facebook của bạn</label>
              <input
                required
                inputMode="url"
                autoComplete="off"
                placeholder="facebook.com/ten.cua.ban"
                value={fb}
                onChange={(e) => setFb(e.target.value)}
              />
              <small className="muted" style={{ display: 'block', marginTop: 4 }}>
                Để shop liên hệ và báo đơn cho bạn. Mở Facebook, vào trang cá nhân, bấm &quot;Sao chép liên kết&quot;.
              </small>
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