'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { money } from '@/lib/format';
import { deleteImage } from '@/lib/imageApi';
import AdminAddOrder from '@/components/AdminAddOrder';
import { revalidateShop } from '@/lib/revalidateShop';

type Item = { name: string; price: number; qty: number; image?: string; slug?: string };
type Cand = { image_url: string | null; slug: string; price: number };
type Order = {
  id: string;
  code: string;
  created_at: string;
  plan: 'full' | 'half';
  total: number;
  items: Item[];
  customer_name: string | null;
  customer_email: string | null;
  customer_facebook?: string | null;
  status: string;
  note: string | null;
  bill_url?: string | null;
  bill_size?: number | null;
  reported_at?: string | null;
};
type Msg = { type: 'ok' | 'error'; text: string } | null;

const NEED_TABLE =
  'Chưa có bảng orders. Mở file orders.sql, copy nội dung rồi chạy trong Supabase → SQL Editor.';

const STATUS: { key: string; label: string; color: string }[] = [
  { key: 'new', label: 'Chưa báo ck', color: '#94a3b8' },
  { key: 'reported', label: 'Khách báo đã ck', color: '#c2410c' },
  { key: 'deposited', label: 'Đã cọc', color: '#1d4ed8' },
  { key: 'paid', label: 'Đã trả đủ', color: '#15803d' },
  { key: 'done', label: 'Hoàn tất', color: '#475569' },
  { key: 'cancelled', label: 'Đã hủy', color: '#b91c1c' },
];
const stOf = (k: string) => STATUS.find((s) => s.key === k) || STATUS[0];

// Các tab lọc. "Cần xử lý" = đơn khách đã báo ck hoặc đang xử lý; đơn chưa báo ck (khách mới mở QR) nằm riêng cho đỡ rối.
const TABS: { key: string; label: string; match: (st: string) => boolean }[] = [
  { key: 'all', label: 'Tất cả', match: () => true },
  { key: 'active', label: 'Cần xử lý', match: (st) => st === 'reported' || st === 'deposited' || st === 'paid' },
  { key: 'reported', label: 'Khách báo đã ck', match: (st) => st === 'reported' },
  { key: 'new', label: 'Chưa báo ck', match: (st) => st === 'new' },
  { key: 'done', label: 'Hoàn tất', match: (st) => st === 'done' },
  { key: 'cancelled', label: 'Đã hủy', match: (st) => st === 'cancelled' },
];

const norm = (s: string) =>
  s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '');
const dt = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const sizeText = (n?: number | null) =>
  n == null ? 'không rõ' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`;
const deposit = (o: Order) => (o.plan === 'full' ? o.total : Math.round(o.total / 2));

export default function Orders() {
  const s = getSupabase();
  const [items, setItems] = useState<Order[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  // Đơn cũ chưa lưu ảnh: tra theo tên trong bảng sản phẩm (có thể ra nhiều mẫu trùng tên)
  const [cands, setCands] = useState<Record<string, Cand[]>>({});

  const load = useCallback(async () => {
    const { data, error } = await s.from('orders').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) {
      setMsg({ type: 'error', text: /orders/.test(error.message) && /not exist|find|schema/i.test(error.message) ? NEED_TABLE : error.message });
    } else {
      setItems((data as Order[]) || []);
    }
    setLoading(false);
  }, [s]);

  useEffect(() => { load(); }, [load]);

  const openOrder = items.find((o) => o.id === open) || null;
  useEffect(() => {
    if (!openOrder) return;
    const need = Array.from(new Set(openOrder.items.filter((i) => !i.image && !(i.name in cands)).map((i) => i.name)));
    if (!need.length) return;
    let alive = true;
    s.from('products').select('name,slug,price,image_url').in('name', need).then(({ data }) => {
      if (!alive) return;
      const m: Record<string, Cand[]> = {};
      for (const n of need) m[n] = [];
      for (const r of (data as any[]) || []) (m[r.name] ||= []).push({ image_url: r.image_url, slug: r.slug, price: Number(r.price) });
      setCands((c) => ({ ...c, ...m }));
    });
    return () => { alive = false; };
  }, [openOrder, cands, s]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of TABS) c[t.key] = items.filter((o) => t.match(o.status)).length;
    return c;
  }, [items]);

  // Tổng dung lượng ảnh bill đang lưu trên R2
  const billStat = useMemo(() => {
    const withBill = items.filter((o) => o.bill_url);
    return { count: withBill.length, bytes: withBill.reduce((a, o) => a + (o.bill_size || 0), 0), unknown: withBill.filter((o) => o.bill_size == null).length };
  }, [items]);

  // Đơn nghi trùng: cùng danh sách món + tổng tiền, tạo cách nhau dưới 3 ngày (chưa hủy)
  const dupOf = useMemo(() => {
    const sig = (o: Order) => o.total + '#' + o.items.map((i) => `${i.name}|${i.qty}`).sort().join(';');
    const groups = new Map<string, Order[]>();
    for (const o of items) {
      if (o.status === 'cancelled') continue;
      groups.set(sig(o), [...(groups.get(sig(o)) || []), o]);
    }
    const dup = new Set<string>();
    groups.forEach((list) => {
      for (const a of list) {
        if (list.some((b) => b.id !== a.id && Math.abs(+new Date(a.created_at) - +new Date(b.created_at)) < 3 * 86400000)) dup.add(a.id);
      }
    });
    return dup;
  }, [items]);

  const shown = useMemo(() => {
    const q = norm(search.trim());
    return items.filter((o) => {
      if (!(TABS.find((t) => t.key === filter) || TABS[0]).match(o.status)) return false;
      if (!q) return true;
      return norm([o.code, o.customer_name || '', o.customer_email || '', o.customer_facebook || '', o.note || '', ...o.items.map((i) => i.name)].join(' ')).includes(q);
    });
  }, [items, filter, search]);

  // Tổng tiền các đơn chưa hủy trong danh sách đang hiện
  const sum = useMemo(() => shown.filter((o) => o.status !== 'cancelled' && o.status !== 'new').reduce((a, o) => a + o.total, 0), [shown]);

  async function setStatus(o: Order, status: string) {
    const { error } = await s.from('orders').update({ status, updated_at: new Date().toISOString() }).eq('id', o.id);
    if (error) return setMsg({ type: 'error', text: error.message });
    setItems((l) => l.map((x) => (x.id === o.id ? { ...x, status } : x)));
    void revalidateShop(); // số "đã mua" cạnh trái tim cập nhật ngay
  }

  async function saveNote(o: Order, note: string) {
    if ((o.note || '') === note) return;
    const { error } = await s.from('orders').update({ note: note.trim() || null }).eq('id', o.id);
    if (error) return setMsg({ type: 'error', text: error.message });
    setItems((l) => l.map((x) => (x.id === o.id ? { ...x, note: note.trim() || null } : x)));
    setMsg({ type: 'ok', text: `Đã lưu ghi chú đơn ${o.code}.` });
  }

  async function del(o: Order) {
    if (!confirm(`Xóa hẳn đơn ${o.code}? Không khôi phục được.`)) return;
    const { error } = await s.from('orders').delete().eq('id', o.id);
    if (error) return setMsg({ type: 'error', text: error.message });
    await deleteImage(o.bill_url || null);
    setItems((l) => l.filter((x) => x.id !== o.id));
  }

  // Xem bill xong thì xóa ảnh khỏi R2 cho nhẹ kho; đơn vẫn giữ nguyên
  async function removeBill(o: Order) {
    if (!o.bill_url) return;
    if (!confirm(`Xóa ảnh bill của đơn ${o.code} khỏi kho ảnh? Ảnh không khôi phục được, đơn hàng vẫn được giữ.`)) return;
    await deleteImage(o.bill_url);
    const { error } = await s.from('orders').update({ bill_url: null, bill_size: null }).eq('id', o.id);
    if (error) return setMsg({ type: 'error', text: error.message });
    setItems((l) => l.map((x) => (x.id === o.id ? { ...x, bill_url: null, bill_size: null } : x)));
    setMsg({ type: 'ok', text: `Đã xóa ảnh bill của đơn ${o.code}.` });
  }

  // Xóa bill hàng loạt cho các đơn đã xong việc (Hoàn tất / Đã hủy)
  async function removeBillsDone() {
    const list = items.filter((o) => o.bill_url && (o.status === 'done' || o.status === 'cancelled'));
    if (!list.length) return setMsg({ type: 'ok', text: 'Không có ảnh bill nào của đơn Hoàn tất / Đã hủy.' });
    if (!confirm(`Xóa ${list.length} ảnh bill của các đơn Hoàn tất / Đã hủy? Ảnh không khôi phục được, đơn vẫn được giữ.`)) return;
    await Promise.all(list.map((o) => deleteImage(o.bill_url || null)));
    const { error } = await s.from('orders').update({ bill_url: null, bill_size: null }).in('id', list.map((o) => o.id));
    if (error) return setMsg({ type: 'error', text: error.message });
    setMsg({ type: 'ok', text: `Đã xóa ${list.length} ảnh bill.` });
    load();
  }

  // Xóa hàng loạt các đơn khách chỉ mở QR rồi bỏ đi (chưa báo ck) quá 3 ngày
  async function cleanStale() {
    const cut = Date.now() - 3 * 86400000;
    const stale = items.filter((o) => o.status === 'new' && +new Date(o.created_at) < cut);
    if (!stale.length) return setMsg({ type: 'ok', text: 'Không có đơn chưa báo ck nào quá 3 ngày.' });
    if (!confirm(`Xóa ${stale.length} đơn khách chưa báo chuyển khoản và đã quá 3 ngày?`)) return;
    const { error } = await s.from('orders').delete().in('id', stale.map((o) => o.id));
    if (error) return setMsg({ type: 'error', text: error.message });
    await Promise.all(stale.map((o) => deleteImage(o.bill_url || null))); // phòng đơn có bill mà bị đặt lại về "chưa báo ck"
    setMsg({ type: 'ok', text: `Đã xóa ${stale.length} đơn.` });
    load();
  }

  return (
    <>
      <h1>Đơn hàng</h1>
      <p className="ad-sub">
        Đơn hiện ở tab "Cần xử lý" khi khách bấm báo đã chuyển khoản (hoặc gửi ảnh bill). Khách chỉ mới mở QR thì nằm ở "Chưa báo ck". Bạn kiểm tra tiền về tài khoản rồi đổi trạng thái.
      </p>

      {msg && <p className={`notice ${msg.type === 'ok' ? 'success' : ''}`} style={{ marginBottom: 14 }}>{msg.text}</p>}

      <div className="ad-bar">
        <input className="ad-input grow" placeholder="Tìm theo mã đơn, tên khách, email, sản phẩm..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <AdminAddOrder onDone={(text) => { setMsg({ type: 'ok', text }); setFilter('all'); load(); }} />
        <button type="button" className="btn secondary" onClick={load}>Tải lại</button>
        <button type="button" className="btn secondary" onClick={removeBillsDone} title="Xóa ảnh bill của các đơn Hoàn tất / Đã hủy">Xóa bill đơn đã xong</button>
        <button type="button" className="btn secondary" onClick={cleanStale} title="Xóa đơn chưa báo ck quá 3 ngày">Dọn đơn ảo</button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        {TABS.map((f) => (
          <button
            key={f.key}
            type="button"
            className={`btn sm ${filter === f.key ? '' : 'secondary'}`}
            onClick={() => setFilter(f.key)}
          >
            {f.label} ({counts[f.key] || 0})
          </button>
        ))}
      </div>

      <p className="muted" style={{ margin: '0 0 6px' }}>
        🧾 Ảnh bill đang lưu: <b>{billStat.count}</b> ảnh, tổng <b>{sizeText(billStat.bytes)}</b>
        {billStat.count > 0 && <> (trung bình {sizeText(Math.round(billStat.bytes / Math.max(1, billStat.count - billStat.unknown)))}/ảnh)</>}
        {billStat.unknown > 0 && <> · {billStat.unknown} ảnh cũ chưa ghi dung lượng</>}
      </p>
      <p className="muted" style={{ margin: '0 0 10px' }}>
        {shown.length} đơn · tổng giá trị {money(sum)} (không tính đơn đã hủy và đơn chưa báo ck)
      </p>

      <div className="panel tablewrap">
        <table className="ad-table">
          <thead>
            <tr><th>Mã đơn</th><th>Thời gian</th><th>Khách</th><th>Cách trả</th><th>Tổng</th><th>Trạng thái</th><th></th></tr>
          </thead>
          <tbody>
            {shown.map((o) => {
              const st = stOf(o.status);
              const isOpen = open === o.id;
              return (
                <Fragment key={o.id}>
                  <tr>
                    <td>
                      <strong>{o.code}</strong>
                      {dupOf.has(o.id) && <span className="badge-st off" style={{ marginLeft: 6, color: '#b45309' }} title="Có đơn khác cùng món và cùng tổng tiền gần đây. Nếu là đặt lặp thì bấm Đã hủy cho đơn thừa.">Nghi trùng</span>}
                    </td>
                    <td>{dt(o.created_at)}</td>
                    <td>
                      {o.customer_name || o.customer_email || <span className="muted">Khách vãng lai</span>}
                      {o.customer_facebook && (
                        <div><a href={o.customer_facebook} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, textDecoration: 'underline' }}>Facebook</a></div>
                      )}
                    </td>
                    <td>{o.plan === 'full' ? 'Cọc full' : 'Cọc 50%'}{o.bill_url && <span title={`Có ảnh bill (${sizeText(o.bill_size)})`}> 🧾</span>}</td>
                    <td><strong>{money(o.total)}</strong></td>
                    <td>
                      <select
                        className="ad-input"
                        style={{ width: 'auto', fontWeight: 700, color: st.color }}
                        value={o.status}
                        onChange={(e) => setStatus(o, e.target.value)}
                      >
                        {STATUS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                      </select>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn secondary sm" onClick={() => setOpen(isOpen ? null : o.id)}>
                        {isOpen ? 'Đóng' : 'Chi tiết'}
                      </button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={7} style={{ background: 'rgba(127,127,127,.07)' }}>
                        <div style={{ display: 'grid', gap: 10 }}>
                          <div>
                            {o.items.map((i, k) => {
                              const list: Cand[] = i.image ? [{ image_url: i.image, slug: i.slug || '', price: i.price }] : (cands[i.name] || []);
                              // nhiều mẫu trùng tên: ưu tiên mẫu cùng giá (giá bán trong đơn có thể là giá đã giảm nên vẫn hiện tất cả)
                              const same = list.filter((c) => c.price === i.price);
                              const show = same.length && same.length < list.length ? [...same, ...list.filter((c) => c.price !== i.price)] : list;
                              return (
                                <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 0' }}>
                                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                                    {show.slice(0, 4).map((c, n) => c.image_url ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img key={n} src={c.image_url} alt={i.name} title="Bấm để phóng to" onClick={() => setZoom(c.image_url)}
                                        style={{ width: 64, height: 64, objectFit: 'contain', borderRadius: 8, cursor: 'zoom-in', background: 'rgba(255,255,255,.06)', border: n === 0 ? '1px solid rgba(128,128,128,.5)' : '1px dashed rgba(128,128,128,.4)' }} />
                                    ) : null)}
                                    {!show.length && <div style={{ width: 64, height: 64, borderRadius: 8, border: '1px dashed rgba(128,128,128,.4)', display: 'grid', placeItems: 'center', fontSize: 11 }} className="muted">{i.name in cands || i.image ? 'Không có ảnh' : '...'}</div>}
                                  </div>
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div>{i.name} × {i.qty}</div>
                                    {!i.image && show.length > 1 && <div className="muted" style={{ fontSize: 12 }}>Có {show.length} mẫu trùng tên (đơn cũ chưa lưu ảnh), ảnh viền liền là mẫu cùng giá.</div>}
                                  </div>
                                  <span>{money(i.price * i.qty)}</span>
                                </div>
                              );
                            })}
                          </div>
                          {o.bill_url ? (
                            <div>
                              <div className="muted" style={{ marginBottom: 6 }}>Ảnh bill khách gửi · {sizeText(o.bill_size)}{o.reported_at ? ` · ${dt(o.reported_at)}` : ''}:</div>
                              <a href={o.bill_url} target="_blank" rel="noopener noreferrer">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={o.bill_url} alt={`Bill ${o.code}`} style={{ maxWidth: 260, maxHeight: 340, borderRadius: 10, border: '1px solid rgba(128,128,128,.4)' }} />
                              </a>
                              <div style={{ marginTop: 8 }}>
                                <button type="button" className="btn secondary sm" onClick={() => removeBill(o)}>Xóa ảnh bill (đã xem xong)</button>
                              </div>
                            </div>
                          ) : o.status === 'reported' ? (
                            <div className="muted">Khách báo đã chuyển khoản nhưng chưa gửi ảnh bill{o.reported_at ? ` (${dt(o.reported_at)})` : ''}.</div>
                          ) : null}
                          <div className="muted">
                            Khách cọc: <strong>{money(deposit(o))}</strong>
                            {o.plan === 'half' && <> · Còn lại khi hàng về: <strong>{money(o.total - deposit(o))}</strong></>}
                            {o.customer_email && <> · {o.customer_email}</>}
                          </div>
                          {o.customer_facebook && (
                            <div>
                              Facebook khách:{' '}
                              <a href={o.customer_facebook} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>
                                {o.customer_facebook.replace(/^https?:\/\/(www\.|m\.)?/, '')}
                              </a>
                            </div>
                          )}
                          <div className="field" style={{ margin: 0 }}>
                            <label>Ghi chú (tự lưu khi bấm ra ngoài)</label>
                            <textarea
                              className="ad-input"
                              rows={2}
                              defaultValue={o.note || ''}
                              placeholder="VD: khách Facebook A, đã gửi bill, hẹn ngày lấy..."
                              onBlur={(e) => saveNote(o, e.target.value)}
                            />
                          </div>
                          <div>
                            <button type="button" className="btn danger sm" onClick={() => del(o)}>Xóa đơn</button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!loading && !shown.length && (
              <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 28 }}>Chưa có đơn nào.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {zoom && (
        <div onClick={() => setZoom(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.8)', zIndex: 1000, display: 'grid', placeItems: 'center', cursor: 'zoom-out', padding: 16 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom} alt="" style={{ maxWidth: '95vw', maxHeight: '92vh', borderRadius: 10 }} />
        </div>
      )}
    </>
  );
}