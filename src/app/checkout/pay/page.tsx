'use client';
import { useEffect, useRef, useState } from 'react';
import { CONTACTS, SHOP_INFO, contactLink } from '@/lib/shopInfo';
import { CHECKOUT_KEY, DEPOSIT_RATE, PAYMENT, amountFor, depositOf, qrUrl, transferNote, type Plan } from '@/lib/payment';
import { money } from '@/lib/format';
import { getSupabase } from '@/lib/supabase';
import { compressBill } from '@/lib/compressBill';
import { chromeIntent, detectInApp } from '@/lib/inApp';
import { CONFIRMED, fetchStatus } from '@/lib/orderSync';
import '@/app/shop.css';
import '../checkout.css';

type Snapshot = { code: string; total: number; plan?: Plan; reported?: boolean; items: { name: string; price: number; qty: number }[] };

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

// Ghi đơn lên server. CHỈ gọi lúc khách gửi bill chuyển khoản: chưa gửi bill thì đơn chưa được ghi vào hệ thống.
// Trả về null nếu ghi được, ngược lại trả về lý do lỗi
async function saveOrder(d: Snapshot): Promise<string | null> {
  try {
    let token = '';
    try { token = (await getSupabase().auth.getSession()).data.session?.access_token || ''; } catch { /* chưa đăng nhập */ }
    const r = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ code: d.code, total: d.total, plan: d.plan, items: d.items }),
    });
    if (r.ok) return null;
    const j = await r.json().catch(() => null);
    return j?.error || `Server báo lỗi (mã ${r.status})`;
  } catch {
    return 'Không kết nối được tới shop';
  }
}

// Tin nhắn đặt hàng soạn sẵn gửi cho page
function orderMsg(d: Snapshot): string {
  const itemsText = d.items.map((i) => `- ${i.name} x${i.qty}`).join('\n');
  const dep = depositOf(d.total);
  const pc = Math.round(DEPOSIT_RATE * 100);
  return d.plan === 'full'
    ? `Mình đặt đơn ${d.code}:\n${itemsText}\nTổng ${money(d.total)}, mình đã thanh toán đủ và đã gửi bill trên web ạ.`
    : `Mình đặt đơn ${d.code}:\n${itemsText}\nTổng ${money(d.total)}, mình đã cọc ${pc}% (${money(dep)}), phần còn lại ${money(d.total - dep)} thanh toán khi hàng về. Mình đã gửi bill trên web ạ.`;
}

export default function Checkout() {
  const [snap, setSnap] = useState<Snapshot | null | undefined>(undefined);
  const [qrFailed, setQrFailed] = useState(false);
  const [bill, setBill] = useState<File | null>(null);
  const [billPrev, setBillPrev] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [inApp, setInApp] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  useEffect(() => { setInApp(detectInApp()); }, []);
  const [confirmed, setConfirmed] = useState(false); // shop đã xác nhận cọc
  const [reportMsg, setReportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const msgRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => { if (reportMsg) msgRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [reportMsg]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHECKOUT_KEY);
      const d = raw ? JSON.parse(raw) : null;
      const ok = d && Array.isArray(d.items) && d.items.length;
      if (ok && d.plan !== 'full' && d.plan !== 'half') { window.location.replace('/checkout'); return; } // chưa chọn cách thanh toán
      setSnap(ok ? d : null);
    } catch {
      setSnap(null);
    }
  }, []);

  // Khi khách đã báo ck: cứ 20 giây hỏi xem shop xác nhận chưa (xác nhận xong giỏ tự xóa ở trang chủ)
  useEffect(() => {
    if (!snap?.reported || confirmed) return;
    let off = false;
    async function poll() {
      const st = snap ? await fetchStatus(snap.code) : null;
      if (!off && st && CONFIRMED.includes(st)) setConfirmed(true);
    }
    poll();
    const t = setInterval(poll, 20000);
    return () => { off = true; clearInterval(t); };
  }, [snap, confirmed]);

  async function pickBill(f: File | null) {
    setReportMsg(null);
    if (billPrev) URL.revokeObjectURL(billPrev);
    if (!f) { setBill(null); setBillPrev(null); return; }
    // một số máy Android không báo loại file (type rỗng) nên chỉ chặn khi chắc chắn không phải ảnh
    if (f.type && !/^image\//.test(f.type)) { setReportMsg({ ok: false, text: 'Hãy chọn file ảnh (JPG, PNG, WebP).' }); return; }
    try {
      const small = await compressBill(f);
      setBill(small);
      setBillPrev(URL.createObjectURL(small));
    } catch {
      setReportMsg({ ok: false, text: 'Không đọc được ảnh này. Bạn thử chụp màn hình bill (screenshot) rồi chọn ảnh đó nhé.' });
    }
  }

  // Báo đã chuyển khoản (kèm ảnh bill nếu có): đơn mới được tính là "khách đã báo ck" trong trang admin
  async function reportPaid() {
    if (!snap) return;
    if (!bill) { setReportMsg({ ok: false, text: 'Bạn cần chọn ảnh bill trước khi gửi.' }); return; }
    setSending(true);
    setReportMsg(null);
    try {
      // Đơn chỉ được ghi vào hệ thống ngay lúc gửi bill (chưa gửi bill thì không có đơn, giỏ hàng cũng giữ nguyên)
      const saveErr = await saveOrder(snap);
      if (saveErr) throw new Error(`Chưa ghi được đơn: ${saveErr}. Bạn kiểm tra mạng rồi bấm gửi lại nhé.`);
      const fd = new FormData();
      fd.append('code', snap.code);
      if (bill) fd.append('file', bill);
      let res: Response;
      try {
        res = await fetch('/api/orders/report', { method: 'POST', body: fd });
      } catch {
        throw new Error('Mạng bị ngắt nên chưa gửi được. Bạn kiểm tra wifi/4G rồi bấm gửi lại nhé.');
      }
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error || (res.status === 413 ? 'Ảnh quá nặng, bạn chọn ảnh khác nhẹ hơn nhé.' : 'Gửi không được (mã ' + res.status + '), bạn thử lại nhé.'));
      const next = { ...snap, reported: true };
      setSnap(next);
      try {
        localStorage.setItem(CHECKOUT_KEY, JSON.stringify(next));
        // Gửi bill xong thì xóa giỏ hàng hiện tại của khách (đơn đã được lưu, thông tin đơn vẫn giữ ở trang này)
        Object.keys(localStorage).filter((k) => k.startsWith('list-order-cart')).forEach((k) => localStorage.removeItem(k));
      } catch { /* bỏ qua */ }
      setBill(null);
      setBillPrev(null);
      // Tự mở tin nhắn tới page với nội dung đặt hàng soạn sẵn
      const c = CONTACTS.find((x) => !/zalo/i.test(x.label + x.url));
      // Không mở sẵn tab trống nữa (Cốc Cốc hiện nó thành cửa sổ trắng). Mở tin nhắn sau khi gửi xong; bị chặn thì hiện nút cho khách bấm.
      let opened = false;
      if (c) {
        navigator.clipboard?.writeText(orderMsg(next)).catch(() => {});
        try { opened = !!window.open(contactLink(c.url, orderMsg(next)), '_blank'); } catch { opened = false; }
      }
      if (c && opened) {
        setReportMsg({ ok: true, text: 'Đã gửi bill. Đang mở tin nhắn cho shop, bạn chỉ cần bấm gửi nhé!' });
      } else {
        setReportMsg({ ok: true, text: 'Đã gửi bill cho shop. Cảm ơn bạn!' });
        setPopupBlocked(true);
      }
    } catch (e) {
      setReportMsg({ ok: false, text: (e as Error).message });
    } finally {
      setSending(false);
    }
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
        <a className="pay-back" href="/checkout">← Đổi cách thanh toán</a>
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
  const full = snap.plan === 'full';
  const deposit = depositOf(snap.total);
  const rest = snap.total - deposit;
  const pct = Math.round(DEPOSIT_RATE * 100);
  const pay = amountFor(snap.plan === 'full' ? 'full' : 'half', snap.total); // số tiền chuyển lần này
  const img = qrFailed ? PAYMENT.qrImage : qrUrl(pay, note);
  const hasAmountInQr = !qrFailed && img !== PAYMENT.qrImage;
  const msg = orderMsg(snap);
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
            <h2><i>1</i> {full ? 'Quét mã QR để thanh toán' : 'Quét mã QR để cọc'}</h2>

            <div className="pay-amount">
              <span>{full ? 'Số tiền thanh toán (đủ đơn)' : `Số tiền cọc (${pct}% giá trị đơn)`}</span>
              <strong>{money(pay)}</strong>
            </div>
            {full ? (
              <p className="pay-note">Thanh toán đủ <b>{money(snap.total)}</b> · Không cần trả thêm khi hàng về.</p>
            ) : (
              <p className="pay-note">
                Tổng đơn <b>{money(snap.total)}</b> · Cọc ngay <b>{money(deposit)}</b> · Còn lại <b>{money(rest)}</b> thanh toán nốt <b>khi hàng về</b>.
              </p>
            )}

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
                  <div><dt>{full ? 'Số tiền' : 'Số tiền cọc'}</dt><dd><b>{money(pay)}</b><CopyBtn text={String(pay)} /></dd></div>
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
                <li>Chuyển khoản xong, <b>chụp màn hình bill</b>.</li>
                <li><b>Chọn ảnh bill</b> rồi bấm <b>Gửi bill</b> ngay trên trang này (bắt buộc, mã đơn <b>{snap.code}</b>).</li>
                <li>Gửi bill xong, <b>tin nhắn đặt hàng tới shop tự mở</b>, bạn chỉ cần bấm gửi để shop chốt đơn.</li>
                {full ? (
                  <li>Shop xác nhận và gửi hàng.</li>
                ) : (
                  <li>Khi hàng về, shop báo và bạn thanh toán nốt <b>{money(rest)}</b>.</li>
                )}
              </ul>
              <div className="pay-bill">
                {snap.reported ? (
                  confirmed ? (
                    <p className="pay-ok">✓ Shop đã xác nhận đơn <b>{snap.code}</b>. Cảm ơn bạn đã ủng hộ shop!</p>
                  ) : (
                    <p className="pay-ok">✓ Shop đã nhận bill của đơn <b>{snap.code}</b>. Giỏ hàng của bạn đã được xóa. Khi shop kiểm tra xong, trang này sẽ báo xác nhận.</p>
                  )
                ) : (
                  <>
                    {inApp && (
                      <div className="pay-inapp">
                        <b>⚠ Bạn đang mở trong {inApp}.</b> Trình duyệt này hay lỗi khi chọn ảnh và gửi bill.
                        <br />Cách chắc nhất: mở trang này bằng <b>Chrome / Safari</b> rồi gửi bill (đơn không mất).
                        <div className="pay-inapp-btns">
                          {chromeIntent(window.location.href) && (
                            <a href={chromeIntent(window.location.href)!}>Mở bằng Chrome</a>
                          )}
                          <button
                            type="button"
                            onClick={() => { navigator.clipboard?.writeText(window.location.href).then(() => setLinkCopied(true)).catch(() => {}); }}
                          >
                            {linkCopied ? '✓ Đã sao chép link' : 'Sao chép link'}
                          </button>
                        </div>
                        <small>Hoặc bấm dấu <b>⋯</b> (góc trên/dưới màn hình) rồi chọn <b>Mở bằng trình duyệt</b>.</small>
                      </div>
                    )}
                    <label className="pay-file">
                      <input type="file" accept="image/*" onChange={(e) => pickBill(e.target.files?.[0] || null)} />
                      <span>{bill ? 'Chọn ảnh khác' : '📎 Chọn ảnh bill (bắt buộc)'}</span>
                    </label>
                    {billPrev && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="pay-billimg" src={billPrev} alt="Ảnh bill" />
                    )}
                    {reportMsg && !reportMsg.ok && <p ref={msgRef} className="pay-err">⚠ {reportMsg.text}</p>}
                    <button type="button" className="pay-btn" disabled={sending || !bill} onClick={reportPaid}>
                      {sending ? 'Đang gửi...' : 'Gửi bill'}
                    </button>
                  </>
                )}
                {reportMsg?.ok && <p ref={msgRef} className="pay-ok">{reportMsg.text}</p>}
              </div>
              {snap.reported && (() => {
                const c = CONTACTS.find((x) => !/zalo/i.test(x.label + x.url));
                return c ? (
                  <a
                    className="pay-link"
                    href={contactLink(c.url, msg)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => navigator.clipboard?.writeText(msg).catch(() => {})}
                  >
                    {popupBlocked ? 'Tin nhắn chưa mở? Bấm vào đây để nhắn cho shop' : 'Mở lại tin nhắn cho shop'}
                  </a>
                ) : null;
              })()}
              {confirmed && <a className="pay-btn" style={{ marginTop: 10 }} href="/">Về trang chủ</a>}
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
                {full ? (
                  <>
                    <div><span>Thanh toán đủ (chuyển bây giờ)</span><b>{money(snap.total)}</b></div>
                  </>
                ) : (
                  <>
                    <div><span>Cọc {pct}% (chuyển bây giờ)</span><b>{money(deposit)}</b></div>
                    <div><span>Còn lại (trả khi hàng về)</span><b>{money(rest)}</b></div>
                  </>
                )}
              </div>
            </details>
          </div>
        </div>
      </main>
    </div>
  );
}