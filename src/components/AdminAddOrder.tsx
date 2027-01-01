'use client';
import { useEffect, useMemo, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { money } from '@/lib/format';
import { cleanFb } from '@/lib/facebook';
import { revalidateShop } from '@/lib/revalidateShop';
import { newOrderCode, type Plan } from '@/lib/payment';

type Line = { name: string; price: number; qty: number; image: string; slug: string };
type Found = { name: string; slug: string; price: number; image_url: string | null };

const STATUSES = [
  { key: 'deposited', label: 'Đã cọc' },
  { key: 'paid', label: 'Đã trả đủ' },
  { key: 'done', label: 'Hoàn tất' },
  { key: 'new', label: 'Chưa báo ck' },
];

// Gõ 1270 -> 1.270.000đ (giống ô nhập giá ở trang sản phẩm); gõ đủ số (từ 10000 trở lên) thì giữ nguyên
const toVnd = (n: number) => (n > 0 && n < 10000 ? n * 1000 : n);
const norm = (s: string) => s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Admin tự thêm đơn cho khách đặt ngoài web (nhắn tin, mua trực tiếp...), kể cả khách ẩn danh. */
export default function AdminAddOrder({ onDone }: { onDone: (text: string) => void }) {
  const s = getSupabase();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [fb, setFb] = useState('');
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState<Plan>('half');
  const [status, setStatus] = useState('deposited');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found[]>([]);
  const [cName, setCName] = useState('');
  const [cPrice, setCPrice] = useState('');
  const [totalIn, setTotalIn] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Tìm sản phẩm theo từng chữ (không cần đúng thứ tự)
  useEffect(() => {
    const words = norm(q.trim()).split(/\s+/).filter(Boolean);
    if (!words.length) { setFound([]); return; }
    let alive = true;
    const t = setTimeout(async () => {
      let query = s.from('products').select('name,slug,price,image_url').limit(8);
      for (const w of words) query = query.ilike('name', `%${w}%`);
      const { data } = await query;
      if (alive) setFound(((data as any[]) || []).map((r) => ({ name: r.name, slug: r.slug, price: Number(r.price), image_url: r.image_url })));
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q, s]);

  const sum = useMemo(() => lines.reduce((n, l) => n + l.price * l.qty, 0), [lines]);
  const total = totalIn.trim() ? toVnd(Math.round(Number(totalIn.replace(/[^\d]/g, '')))) : sum;

  function addFound(f: Found) {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.slug && l.slug === f.slug);
      if (i >= 0) return ls.map((l, k) => (k === i ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, { name: f.name, price: f.price, qty: 1, image: f.image_url || '', slug: f.slug }];
    });
    setQ('');
    setFound([]);
  }
  function addCustom() {
    const n = cName.trim();
    const p = toVnd(Number(cPrice.replace(/[^\d]/g, '')));
    if (!n || !p) { setErr('Món nhập tay cần có tên và giá.'); return; }
    setErr('');
    setLines((ls) => [...ls, { name: n, price: p, qty: 1, image: '', slug: '' }]);
    setCName('');
    setCPrice('');
  }
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  function reset() {
    setName(''); setFb(''); setEmail(''); setPlan('half'); setStatus('deposited'); setNote('');
    setLines([]); setQ(''); setFound([]); setCName(''); setCPrice(''); setTotalIn(''); setErr('');
  }

  async function save() {
    setErr('');
    if (!lines.length) return setErr('Hãy thêm ít nhất một món.');
    if (!(total > 0)) return setErr('Tổng tiền chưa hợp lệ.');
    let facebook: string | null = null;
    if (fb.trim()) {
      facebook = cleanFb(fb);
      if (!facebook) return setErr('Link Facebook chưa đúng. Ví dụ: facebook.com/ten.cua.khach');
    }
    const mail = email.trim().toLowerCase();
    if (mail && !/^\S+@\S+\.\S+$/.test(mail)) return setErr('Email chưa đúng.');
    setBusy(true);
    try {
      const items = lines.map((l) => ({ name: l.name, price: l.price, qty: Math.max(1, l.qty), image: l.image, slug: l.slug }));
      let saved = '';
      for (let attempt = 0; attempt < 6 && !saved; attempt++) {
        const code = newOrderCode();
        const row: Record<string, unknown> = {
          code, plan, total, items, status,
          customer_name: name.trim() || 'Khách ẩn danh',
          customer_email: mail || null,
          note: note.trim() || null,
          updated_at: new Date().toISOString(),
        };
        if (facebook) row.customer_facebook = facebook;
        let { error } = await s.from('orders').insert(row);
        if (error && /customer_facebook/.test(error.message)) {
          delete row.customer_facebook; // chưa chạy facebook.sql
          ({ error } = await s.from('orders').insert(row));
        }
        if (!error) { saved = code; break; }
        if (error.code !== '23505') throw error; // chỉ thử lại khi trùng mã đơn
      }
      if (!saved) throw new Error('Không tạo được mã đơn, thử lại nhé.');
      reset();
      setOpen(false);
      void revalidateShop();
      onDone(`Đã thêm đơn ${saved}.`);
    } catch (e: any) {
      setErr(e?.message || 'Không lưu được đơn.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return <button type="button" className="btn" onClick={() => setOpen(true)}>+ Thêm đơn</button>;
  }

  const box: React.CSSProperties = { gridColumn: '1 / -1' };
  return (
    <div className="panel" style={{ padding: 18, margin: '0 0 16px', flexBasis: '100%' }}>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <h3 style={{ margin: 0 }}>Thêm đơn cho khách ngoài web</h3>
        <button type="button" className="btn secondary sm" onClick={() => { setOpen(false); setErr(''); }}>Đóng</button>
      </div>
      <p className="muted" style={{ margin: '0 0 12px', fontSize: 13 }}>
        Để trống tên thì ghi là "Khách ẩn danh". Điền email trùng với tài khoản của khách thì khách cũng thấy đơn này trong trang tài khoản của họ.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10 }}>
        <div className="field" style={{ margin: 0 }}>
          <label>Tên khách (không bắt buộc)</label>
          <input className="ad-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Khách ẩn danh" />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label>Link Facebook (không bắt buộc)</label>
          <input className="ad-input" value={fb} onChange={(e) => setFb(e.target.value)} placeholder="facebook.com/..." />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label>Email khách (không bắt buộc)</label>
          <input className="ad-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="để khách thấy đơn trong tài khoản" />
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label>Cách trả</label>
          <select className="ad-input" value={plan} onChange={(e) => setPlan(e.target.value as Plan)}>
            <option value="half">Cọc 50%</option>
            <option value="full">Cọc full</option>
          </select>
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label>Trạng thái</label>
          <select className="ad-input" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
        </div>
      </div>

      <div className="field" style={{ marginTop: 14 }}>
        <label>Thêm món từ shop (gõ tên, gõ từng chữ cũng được)</label>
        <input className="ad-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="VD: astray gundam" />
        {found.length > 0 && (
          <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
            {found.map((f) => (
              <button key={f.slug} type="button" onClick={() => addFound(f)} className="btn secondary"
                style={{ justifyContent: 'flex-start', gap: 10, textAlign: 'left', padding: '6px 10px' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {f.image_url ? <img src={f.image_url} alt="" style={{ width: 38, height: 38, objectFit: 'contain', borderRadius: 6 }} /> : <span style={{ width: 38, height: 38 }} />}
                <span style={{ flex: 1 }}>{f.name}</span>
                <b>{money(f.price)}</b>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="row" style={{ alignItems: 'flex-end', marginBottom: 12 }}>
        <div className="field" style={{ margin: 0, flex: 2, minWidth: 180 }}>
          <label>Hoặc nhập tay món không có trên web</label>
          <input className="ad-input" value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Tên món" />
        </div>
        <div className="field" style={{ margin: 0, flex: 1, minWidth: 120 }}>
          <label>Giá (gõ 1270 = 1.270.000đ)</label>
          <input className="ad-input" inputMode="numeric" value={cPrice} onChange={(e) => setCPrice(e.target.value)} />
        </div>
        <button type="button" className="btn secondary" onClick={addCustom}>+ Thêm món</button>
      </div>

      {lines.length > 0 && (
        <div style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
          {lines.map((l, i) => (
            <div key={i} className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {l.image ? <img src={l.image} alt="" style={{ width: 44, height: 44, objectFit: 'contain', borderRadius: 8 }} /> : <span style={{ width: 44, height: 44 }} />}
              <span style={{ flex: 1, minWidth: 0 }}>{l.name}</span>
              <input className="ad-input" style={{ width: 120 }} inputMode="numeric" value={l.price} onChange={(e) => setLine(i, { price: Math.max(0, Number(e.target.value.replace(/[^\d]/g, '')) || 0) })} aria-label="Giá" />
              <span>×</span>
              <input className="ad-input" style={{ width: 64 }} type="number" min={1} value={l.qty} onChange={(e) => setLine(i, { qty: Math.max(1, Number(e.target.value) || 1) })} aria-label="Số lượng" />
              <b style={{ width: 120, textAlign: 'right' }}>{money(l.price * l.qty)}</b>
              <button type="button" className="btn secondary sm" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))} aria-label="Xóa món">×</button>
            </div>
          ))}
        </div>
      )}

      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="field" style={{ margin: 0, minWidth: 220 }}>
          <label>Tổng tiền (để trống = tự cộng {money(sum)})</label>
          <input className="ad-input" inputMode="numeric" value={totalIn} onChange={(e) => setTotalIn(e.target.value)} placeholder={String(sum || '')} />
        </div>
        <div style={{ fontSize: 18 }}>Tổng đơn: <b>{money(total || 0)}</b></div>
      </div>

      <div className="field" style={{ marginTop: 12 }}>
        <label>Ghi chú</label>
        <textarea className="ad-input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: khách đặt qua Zalo, ship về Hà Nội..." />
      </div>

      {err && <p className="notice" style={{ ...box, marginBottom: 10 }}>{err}</p>}
      <div className="row">
        <button type="button" className="btn" onClick={save} disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu đơn'}</button>
        <button type="button" className="btn secondary" onClick={reset} disabled={busy}>Xóa nhập</button>
      </div>
    </div>
  );
}