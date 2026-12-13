'use client';
import { useEffect, useState } from 'react';
import { CONTACTS, SHOP_INFO, contactLink } from '@/lib/shopInfo';
import { CHECKOUT_KEY, DEPOSIT_RATE, PAYMENT, depositOf, qrUrl, transferNote } from '@/lib/payment';
import { money } from '@/lib/format';
import '@/app/shop.css';
import './checkout.css';

type Snapshot = { code: string; total: number; items: { name: string; price: number; qty: number }[] };

function CopyBtn({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={`pay-copy ${ok ? 'ok' : ''}`}
      onClick={() => {
        const done = () => { setOk(true); setTimeout(() => setOk(false), 1600); };
        if (navigator.clipboard) navigator.clipboard.writeText(text).then(done).catch(() => window.prompt('Sao chép:', text));
        else window.prompt('Sao chép:', text);
      }}
    >
      {ok ? '✓ Đã chép' : 'Chép'}
    </button>
  );
}

export default function Checkout() {
  const [snap, setSnap] = useState<Snapshot | null | undefined>(undefined);
  const [qrFailed, setQrFailed] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHECKOUT_KEY);
      const d = raw ? JSON.parse(raw) : null;
      setSnap(d && Array.isArray(d.items) && d.items.length ? d : null);
    } catch {
      setSnap(null);
    }
  }, []);

  function done() {
    try {
      localStorage.removeItem(CHECKOUT_KEY);
      Object.keys(localStorage).filter((k) => k.startsWith('list-order-cart')).forEach((k) => localStorage.removeItem(k));
    } catch { /* bỏ qua */ }
    window.location.assign('/');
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

  const note = transferNote(snap.items);
  const deposit = depositOf(snap.total);
  const rest = snap.total - deposit;
  const pct = Math.round(DEPOSIT_RATE * 100);
  const img = qrFailed ? PAYMENT.qrImage : qrUrl(deposit, note);
  const hasAmountInQr = !qrFailed && img !== PAYMENT.qrImage;
  const msg = `Mình đã cọc ${pct}% đơn ${snap.code}, số tiền ${money(deposit)}. Phần còn lại ${money(rest)} mình sẽ thanh toán khi hàng về. Gửi shop bill ạ.`;
  const qty = snap.items.reduce((s, i) => s + i.qty, 0);

  return (
    <div className="gh pay">
      {header}
      <main className="pay-main">
        <div className="pay-title">
          <h1>Thanh toán</h1>
          <span className="pay-code">Mã đơn <b>{snap.code}</b></span>
        </div>

        <div className="pay-grid">
          {/* Bước 1: chuyển khoản */}
          <section className="pay-card pay-step1">
            <h2><i>1</i> Quét mã QR để cọc</h2>

            <div className="pay-amount">
              <span>Số tiền cọc ({pct}% giá trị đơn)</span>
              <strong>{money(deposit)}</strong>
            </div>
            <p className="pay-note">
              Tổng đơn <b>{money(snap.total)}</b> · Cọc ngay <b>{money(deposit)}</b> · Còn lại <b>{money(rest)}</b> thanh toán nốt <b>khi hàng về</b>.
            </p>

            <div className="pay-qrbox">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img} alt="Mã QR chuyển khoản" onError={() => setQrFailed(true)} />
            </div>
            <p className="pay-hint">
              {hasAmountInQr
                ? 'Mở app ngân hàng bất kỳ → Quét QR. Số tiền và nội dung được điền sẵn.'
                : 'Mở app ngân hàng bất kỳ → Quét QR, rồi nhập đúng số tiền và nội dung bên dưới.'}
            </p>
            <a className="pay-save" href={img} download={`QR-thanh-toan.png`} target="_blank" rel="noopener noreferrer">
              ⬇ Lưu ảnh QR (nếu đang dùng điện thoại)
            </a>

            <dl className="pay-rows">
              {/* Thông tin tài khoản + số tiền đã có sẵn trong mã QR, chỉ hiện lại khi QR tự tạo bị lỗi */}
              {!hasAmountInQr && (
                <>
                  {PAYMENT.bankName && <div><dt>Ngân hàng</dt><dd>{PAYMENT.bankName}</dd></div>}
                  {PAYMENT.accountNumber && (
                    <div><dt>Số tài khoản</dt><dd><b>{PAYMENT.accountNumber}</b><CopyBtn text={PAYMENT.accountNumber} /></dd></div>
                  )}
                  {PAYMENT.accountName && <div><dt>Chủ tài khoản</dt><dd>{PAYMENT.accountName}</dd></div>}
                  <div><dt>Số tiền cọc</dt><dd><b>{money(deposit)}</b><CopyBtn text={String(deposit)} /></dd></div>
                </>
              )}
              <div className="pay-memo"><dt>Nội dung CK</dt><dd><b>{note}</b><CopyBtn text={note} /></dd></div>
            </dl>
            <p className="pay-warn">Nhớ giữ đúng <b>nội dung chuyển khoản</b> để shop nhận ra đơn của bạn.</p>
          </section>

          {/* Bước 2 + đơn hàng */}
          <div className="pay-side">
            <section className="pay-card pay-step2">
              <h2><i>2</i> Gửi bill cho shop</h2>
              <ul className="pay-steps">
                <li>Chuyển khoản cọc xong, <b>chụp màn hình bill</b>.</li>
                <li>Gửi <b>ảnh bill kèm tin nhắn</b> cho shop qua nút bên dưới (tin nhắn đã soạn sẵn, có mã đơn <b>{snap.code}</b>).</li>
                <li>Khi hàng về, shop báo và bạn thanh toán nốt <b>{money(rest)}</b>.</li>
              </ul>
              <div className="pay-actions">
                {CONTACTS.filter((c) => !/zalo/i.test(c.label + c.url)).map((c, i) => (
                  <a
                    key={c.url}
                    className={`pay-btn ${i > 0 ? 'alt' : ''}`}
                    href={contactLink(c.url, msg)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => navigator.clipboard?.writeText(msg).catch(() => {})}
                  >
                    {c.label.replace(/^Nhắn (qua )?/i, 'Gửi bill qua ')}
                  </a>
                ))}
              </div>
              <button type="button" className="pay-link" onClick={done}>Đã gửi bill xong, xóa giỏ hàng</button>
            </section>

            {SHOP_INFO.zalo && (
              <section className="pay-card pay-step2 pay-step3">
                <h2><i>3</i> Tham gia nhóm Zalo báo hàng về</h2>
                <p className="pay-muted">Hàng về shop sẽ báo trong nhóm. Bạn quét mã QR bằng Zalo, hoặc bấm nút bên dưới để vào nhóm.</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="pay-zq" src="/zalo-group.jpg" alt="Mã QR nhóm Zalo báo hàng" />
                <div className="pay-actions">
                  <a className="pay-btn" href={SHOP_INFO.zalo} target="_blank" rel="noopener noreferrer">Vào nhóm Zalo báo hàng</a>
                </div>
              </section>
            )}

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
              <div className="pay-split">
                <div><span>Cọc {pct}% (chuyển bây giờ)</span><b>{money(deposit)}</b></div>
                <div><span>Còn lại (trả khi hàng về)</span><b>{money(rest)}</b></div>
              </div>
            </details>
          </div>
        </div>
      </main>
    </div>
  );
}