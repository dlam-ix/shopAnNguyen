'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { money } from '@/lib/format';

type Item = { name: string; price: number; qty: number };
type Order = {
  id: string;
  code: string;
  created_at: string;
  plan: 'full' | 'half';
  total: number;
  items: Item[];
  customer_name: string | null;
  customer_email: string | null;
  status: string;
  note: string | null;
};
type Msg = { type: 'ok' | 'error'; text: string } | null;

const NEED_TABLE =
  'Chưa có bảng orders. Mở file orders.sql, copy nội dung rồi chạy trong Supabase → SQL Editor.';

const STATUS: { key: string; label: string; color: string }[] = [
  { key: 'new', label: 'Chờ cọc', color: '#b45309' },
  { key: 'deposited', label: 'Đã cọc', color: '#1d4ed8' },
  { key: 'paid', label: 'Đã trả đủ', color: '#15803d' },
  { key: 'done', label: 'Hoàn tất', color: '#475569' },
  { key: 'cancelled', label: 'Đã hủy', color: '#b91c1c' },
];
const stOf = (k: string) => STATUS.find((s) => s.key === k) || STATUS[0];

const norm = (s: string) =>
  s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '');
const dt = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const deposit = (o: Order) => (o.plan === 'full' ? o.total : Math.round(o.total / 2));

export default function Orders() {
  const s = getSupabase();
  const [items, setItems] = useState<Order[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);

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

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length };
    for (const o of items) c[o.status] = (c[o.status] || 0) + 1;
    return c;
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
      if (filter !== 'all' && o.status !== filter) return false;
      if (!q) return true;
      return norm([o.code, o.customer_name || '', o.customer_email || '', o.note || '', ...o.items.map((i) => i.name)].join(' ')).includes(q);
    });
  }, [items, filter, search]);

  // Tổng tiền các đơn chưa hủy trong danh sách đang hiện
  const sum = useMemo(() => shown.filter((o) => o.status !== 'cancelled').reduce((a, o) => a + o.total, 0), [shown]);

  async function setStatus(o: Order, status: string) {
    const { error } = await s.from('orders').update({ status, updated_at: new Date().toISOString() }).eq('id', o.id);
    if (error) return setMsg({ type: 'error', text: error.message });
    setItems((l) => l.map((x) => (x.id === o.id ? { ...x, status } : x)));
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
    setItems((l) => l.filter((x) => x.id !== o.id));
  }

  return (
    <>
      <h1>Đơn hàng</h1>
      <p className="ad-sub">
        Đơn được ghi lại khi khách mở trang quét QR. Bạn kiểm tra tiền về tài khoản rồi đổi trạng thái cho đơn.
      </p>

      {msg && <p className={`notice ${msg.type === 'ok' ? 'success' : ''}`} style={{ marginBottom: 14 }}>{msg.text}</p>}

      <div className="ad-bar">
        <input className="ad-input grow" placeholder="Tìm theo mã đơn, tên khách, email, sản phẩm..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <button type="button" className="btn secondary" onClick={load}>Tải lại</button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        {[{ key: 'all', label: 'Tất cả' }, ...STATUS].map((f) => (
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

      <p className="muted" style={{ margin: '0 0 10px' }}>
        {shown.length} đơn · tổng giá trị {money(sum)} (không tính đơn đã hủy)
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
                    <td>{o.customer_name || o.customer_email || <span className="muted">Khách vãng lai</span>}</td>
                    <td>{o.plan === 'full' ? 'Cọc full (freeship)' : 'Cọc 50%'}</td>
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
                            {o.items.map((i, k) => (
                              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '3px 0' }}>
                                <span>{i.name} × {i.qty}</span>
                                <span>{money(i.price * i.qty)}</span>
                              </div>
                            ))}
                          </div>
                          <div className="muted">
                            Khách cọc: <strong>{money(deposit(o))}</strong>
                            {o.plan === 'half' && <> · Còn lại khi hàng về: <strong>{money(o.total - deposit(o))}</strong></>}
                            {o.customer_email && <> · {o.customer_email}</>}
                          </div>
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
    </>
  );
}