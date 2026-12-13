'use client';
import { useEffect, useState } from 'react';
import { CHECKOUT_KEY, DEPOSIT_RATE, amountFor, depositOf, type Plan } from '@/lib/payment';
import { money } from '@/lib/format';
import '@/app/shop.css';
import './checkout.css';

type Snapshot = { code: string; total: number; plan?: Plan; items: { name: string; price: number; qty: number }[] };

export default function CheckoutChoose() {
  const [snap, setSnap] = useState<Snapshot | null | undefined>(undefined);
  const [plan, setPlan] = useState<Plan>('full');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHECKOUT_KEY);
      const d = raw ? JSON.parse(raw) : null;
      if (d && Array.isArray(d.items) && d.items.length) {
        setSnap(d);
        if (d.plan === 'half' || d.plan === 'full') setPlan(d.plan);
      } else setSnap(null);
    } catch {
      setSnap(null);
    }
  }, []);

  function next() {
    if (!snap) return;
    try {
      localStorage.setItem(CHECKOUT_KEY, JSON.stringify({ ...snap, plan }));
    } catch { /* bỏ qua */ }
    window.location.assign('/checkout/pay');
  }

  const header = (
    <header className="pay-top">
      <div className="gh-stripe" />
      <div className="pay-top-in">
        <a className="pay-brand" href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" />
          <span>List Order</span>
        </a>
        <a className="pay-back" href="/">← Tiếp tục xem hàng</a>
      </div>
    </header>
  );

  if (snap === undefined) {
    return <div className="gh pay">{header}<main className="pay-main"><p className="pay-muted">Đang tải...</p></main></div>;
  }
  if (!snap) {
    return (
      <div className="gh pay">
        {header}
        <main className="pay-main">
          <section className="pay-card pay-empty">
            <h1>Chưa có đơn hàng</h1>
            <p className="pay-muted">Chọn sản phẩm, thêm vào giỏ rồi bấm Mua hàng nhé.</p>
            <a className="pay-btn" href="/">Về trang chủ</a>
          </section>
        </main>
      </div>
    );
  }

  const deposit = depositOf(snap.total);
  const rest = snap.total - deposit;
  const pct = Math.round(DEPOSIT_RATE * 100);
  const qty = snap.items.reduce((s, i) => s + i.qty, 0);

  const options: { id: Plan; title: string; badge?: string; amount: number; lines: string[] }[] = [
    {
      id: 'full',
      title: 'Cọc full',
      badge: 'Freeship',
      amount: amountFor('full', snap.total),
      lines: ['Chuyển khoản đủ một lần', 'Được freeship', 'Không cần trả thêm khi hàng về'],
    },
    {
      id: 'half',
      title: `Cọc ${pct}% (1/2)`,
      amount: amountFor('half', snap.total),
      lines: [`Cọc trước ${money(deposit)}`, `Còn lại ${money(rest)} thanh toán khi hàng về`],
    },
  ];

  return (
    <div className="gh pay">
      {header}
      <main className="pay-main">
        <div className="pay-title">
          <h1>Chọn cách thanh toán</h1>
          <span className="pay-code">Mã đơn <b>{snap.code}</b></span>
        </div>

        <div className="pay-grid">
          <div className="pay-opts" role="radiogroup" aria-label="Cách thanh toán">
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={plan === o.id}
                className={`pay-opt ${plan === o.id ? 'on' : ''}`}
                onClick={() => setPlan(o.id)}
              >
                <span className="pay-opt-dot" aria-hidden />
                <span className="pay-opt-body">
                  <span className="pay-opt-head">
                    <b>{o.title}</b>
                    {o.badge && <em>{o.badge}</em>}
                  </span>
                  <span className="pay-opt-amount">{money(o.amount)}</span>
                  <span className="pay-opt-sub">{o.lines.join(' · ')}</span>
                </span>
              </button>
            ))}
            <button type="button" className="pay-btn pay-next" onClick={next}>
              Tiếp tục: Quét mã QR ({money(amountFor(plan, snap.total))})
            </button>
          </div>

          <details className="pay-card pay-order" open>
            <summary>
              <span>Đơn hàng ({qty} món)</span>
              <b>{money(snap.total)}</b>
            </summary>
            <ul>
              {snap.items.map((it, i) => (
                <li key={i}>
                  <span className="pay-iname">{it.name}</span>
                  <span className="pay-iqty">{money(it.price)} × {it.qty}</span>
                  <b>{money(it.price * it.qty)}</b>
                </li>
              ))}
            </ul>
            <div className="pay-total"><span>Tổng cộng</span><b>{money(snap.total)}</b></div>
          </details>
        </div>
      </main>
    </div>
  );
}