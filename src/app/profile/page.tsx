'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { cleanFb } from '@/lib/facebook';
import { amountFor, type Plan } from '@/lib/payment';
import { fmtTime, money } from '@/lib/format';
import '@/app/checkout/checkout.css';
import './profile.css';

type Item = { name: string; price: number; qty: number; image?: string; slug?: string };
type Order = {
  code: string; created_at: string; plan: Plan; total: number; items: Item[];
  status: string; reported_at: string | null; has_bill: boolean;
};

// Chỉ 3 trạng thái cho khách: Chưa ck / Đã đặt cọc / Hoàn tất
function statusOf(o: Order): { text: string; cls: string } {
  switch (o.status) {
    case 'deposited':
    case 'paid': return { text: 'Đã đặt cọc', cls: 'reported' };
    case 'done': return { text: 'Hoàn tất', cls: 'ok' };
    default: return { text: 'Chưa ck', cls: 'new' }; // chưa báo ck hoặc đã báo nhưng shop chưa xác nhận
  }
}

const STEPS = ['Đã đặt cọc', 'Đã đặt hàng', 'Hoàn tất'];
const stepOf = (o: Order) => (o.status === 'done' ? 2 : o.status === 'deposited' || o.status === 'paid' ? 1 : 0);
const TABS: { key: 'all' | 'new' | 'dep' | 'done'; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'dep', label: 'Đã đặt cọc' },
  { key: 'done', label: 'Hoàn tất' },
];

export default function Profile() {
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [fb, setFb] = useState('');
  const [fbInput, setFbInput] = useState('');
  const [editing, setEditing] = useState(false);
  const [fbMsg, setFbMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const [orders, setOrders] = useState<Order[] | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'all' | 'new' | 'dep' | 'done'>('all');
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const { data } = await getSupabase().auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error('Bạn cần đăng nhập.');
      const r = await fetch('/api/orders/mine', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Không tải được đơn hàng.');
      setOrders(((j.orders || []) as Order[]).filter((o) => o.status !== 'cancelled')); // đơn đã hủy không hiện
    } catch (e: any) {
      setErr(e?.message || 'Không tải được đơn hàng.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    getSupabase().auth.getSession().then(({ data }) => {
      if (!alive) return;
      const u = data.session?.user;
      if (u) {
        setEmail(u.email ?? null);
        setName(((u.user_metadata?.full_name || u.user_metadata?.name || '') as string).trim());
        const f = (u.user_metadata?.facebook as string) || '';
        setFb(f);
        setFbInput(f);
        loadOrders();
      }
      setReady(true);
    });
    return () => { alive = false; };
  }, [loadOrders]);

  async function saveFb() {
    const clean = cleanFb(fbInput);
    if (!clean) { setFbMsg({ ok: false, text: 'Link Facebook chưa đúng. Ví dụ: facebook.com/ten.cua.ban' }); return; }
    setSaving(true);
    setFbMsg(null);
    const { error } = await getSupabase().auth.updateUser({ data: { facebook: clean } });
    setSaving(false);
    if (error) { setFbMsg({ ok: false, text: error.message }); return; }
    setFb(clean);
    setFbInput(clean);
    setEditing(false);
    setFbMsg({ ok: true, text: 'Đã lưu link Facebook.' });
  }

  async function signOut() {
    await getSupabase().auth.signOut();
    window.location.href = '/';
  }

  function copy(code: string) {
    try { navigator.clipboard?.writeText(code); } catch { /* bỏ qua */ }
    setCopied(code);
    setTimeout(() => setCopied((c) => (c === code ? null : c)), 1500);
  }

  const counts = useMemo(() => {
    const c = { all: 0, new: 0, dep: 0, done: 0 };
    for (const o of orders || []) {
      c.all++;
      const k = stepOf(o);
      if (k === 0) c.new++; else if (k === 1) c.dep++; else c.done++;
    }
    return c;
  }, [orders]);
  const spent = useMemo(() => (orders || []).filter((o) => stepOf(o) >= 1).reduce((s, o) => s + o.total, 0), [orders]);
  const shown = useMemo(
    () => (orders || []).filter((o) => tab === 'all' || (tab === 'new' ? stepOf(o) === 0 : tab === 'dep' ? stepOf(o) === 1 : stepOf(o) === 2)),
    [orders, tab],
  );
  const initial = (name || email || '?').trim().charAt(0).toUpperCase();

  return (
    <div className="pay pf">
      <header className="pay-top">
        <div className="pay-top-in">
          <a className="pay-brand" href="/">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/logo.png" alt="" />List Order</a>
          <a className="pay-back" href="/">← Về cửa hàng</a>
        </div>
      </header>

      <main className="pay-main">
        {!ready ? (
          <div className="pay-card"><p className="pay-muted">Đang tải...</p></div>
        ) : !email ? (
          <div className="pay-card pf-login">
            <h2 style={{ marginBottom: 8 }}>Tài khoản của tôi</h2>
            <p className="pay-muted">Bạn cần đăng nhập để xem tài khoản và đơn hàng.</p>
            <a className="pf-btn" href="/account" style={{ display: 'inline-block', textDecoration: 'none' }}>Đăng nhập / Đăng ký</a>
          </div>
        ) : (
          <>
            {/* Thẻ hồ sơ */}
            <section className="pf-hero">
              <div className="pf-ava">{initial}</div>
              <div className="pf-who">
                <h1>{name || 'Khách hàng'}</h1>
                <div className="pf-mail">{email}</div>
                <div className="pf-chips">
                  {fb ? (
                    <a className="pf-chip fb" href={fb} target="_blank" rel="noopener noreferrer">
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M13.5 22v-8h2.7l.5-3.2h-3.2V8.7c0-.9.4-1.7 1.8-1.7h1.5V4.2S15.5 4 14.3 4C11.8 4 10 5.5 10 8.4v2.4H7.2V14H10v8z" /></svg>
                      {fb.replace(/^https?:\/\/(www\.|m\.)?/, '').slice(0, 34)}
                    </a>
                  ) : (
                    <span className="pf-chip warn">Chưa có link Facebook</span>
                  )}
                </div>
              </div>
              <div className="pf-acts">
                <button className="pf-btn ghost" onClick={() => { setEditing((e) => !e); setFbMsg(null); setFbInput(fb); }}>{fb ? 'Đổi Facebook' : 'Thêm Facebook'}</button>
                <button className="pf-btn ghost" onClick={signOut}>Đăng xuất</button>
              </div>
              {editing && (
                <div className="pf-edit">
                  <input value={fbInput} onChange={(e) => setFbInput(e.target.value)} placeholder="facebook.com/ten.cua.ban" inputMode="url" autoFocus />
                  <button className="pf-btn" onClick={saveFb} disabled={saving}>{saving ? 'Đang lưu...' : 'Lưu'}</button>
                </div>
              )}
              {fbMsg && <p className={`pf-msg ${fbMsg.ok ? 'ok' : 'err'}`}>{fbMsg.text}</p>}
            </section>

            {/* Số liệu nhanh */}
            <section className="pf-stats">
              <div><b>{counts.all}</b><span>Đơn đã đặt</span></div>
              <div><b>{counts.done}</b><span>Hoàn tất</span></div>
              <div className="wide"><b>{money(spent)}</b><span>Tổng đơn đã cọc</span></div>
            </section>

            {/* Thanh lọc */}
            <div className="pf-bar">
              <div className="pf-tabs" role="tablist">
                {TABS.map((t) => (
                  <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>
                    {t.label}<em>{counts[t.key]}</em>
                  </button>
                ))}
              </div>
              <button className="pf-btn ghost" onClick={loadOrders} disabled={loading}>{loading ? 'Đang tải...' : '↻ Tải lại'}</button>
            </div>

            {err && <div className="pay-card"><p className="pf-msg err">{err}</p></div>}
            {orders && !shown.length && !err && (
              <div className="pf-empty">
                <div className="pf-empty-ico">📦</div>
                {orders.length ? 'Không có đơn nào ở mục này.' : 'Bạn chưa có đơn hàng nào. Đơn đặt khi đã đăng nhập sẽ hiện ở đây.'}
              </div>
            )}

            <div className="pf-list">
              {shown.map((o) => {
                const st = statusOf(o);
                const step = stepOf(o);
                const dep = amountFor(o.plan, o.total);
                const open = openCode === o.code;
                const items = o.items || [];
                const qty = items.reduce((n, i) => n + i.qty, 0);
                return (
                  <article className={`pf-order s${step}`} key={o.code}>
                    <div className="pf-o-top">
                      <div>
                        <button className="pf-code" onClick={() => copy(o.code)} title="Bấm để sao chép mã đơn">
                          #{o.code}<small>{copied === o.code ? 'Đã chép' : 'Chép'}</small>
                        </button>
                        <div className="pf-date">{fmtTime(o.created_at)} · {qty} món</div>
                      </div>
                      <span className={`pf-st ${st.cls}`}><i />{st.text}</span>
                    </div>

                    {/* Tiến trình */}
                    <ol className="pf-steps">
                      {STEPS.map((t, k) => (
                        <li key={t} className={k < step ? 'done' : k === step ? 'cur' : ''}><i>{k < step ? '✓' : k + 1}</i><span>{t}</span></li>
                      ))}
                    </ol>

                    {/* Ảnh các món (gọn); bấm để xem chi tiết */}
                    <button className="pf-thumbs" onClick={() => setOpenCode(open ? null : o.code)} aria-expanded={open}>
                      <span className="pf-tstack">
                        {items.slice(0, 4).map((i, k) => (
                          i.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={k} src={i.image} alt="" loading="lazy" />
                          ) : <span key={k} className="pf-ph" />
                        ))}
                        {items.length > 4 && <span className="pf-more">+{items.length - 4}</span>}
                      </span>
                      <span className="pf-tname">
                        {items[0]?.name}{items.length > 1 && <em> và {items.length - 1} món khác</em>}
                      </span>
                      <span className="pf-arrow">{open ? '▲' : '▼'}</span>
                    </button>

                    {open && (
                      <div className="pf-items">
                        {items.map((i, k) => (
                          <div className="pf-it" key={k}>
                            {i.image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={i.image} alt="" loading="lazy" />
                            ) : <div className="pf-ph" />}
                            <div>{i.name}<em>{money(i.price)} × {i.qty}</em></div>
                            <b>{money(i.price * i.qty)}</b>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="pf-sum">
                      <div className="pf-pay">
                        <span>{o.plan === 'full' ? 'Cọc full (thanh toán đủ)' : 'Cọc 50%'}</span>
                        <b>{money(dep)}</b>
                        {o.plan === 'half' && <span className="rest">Còn lại khi hàng về: {money(o.total - dep)}</span>}
                      </div>
                      <div className="pf-total"><span>Tổng đơn</span><b>{money(o.total)}</b></div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </main>
    </div>
  );
}