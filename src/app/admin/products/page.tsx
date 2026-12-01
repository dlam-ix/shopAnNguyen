'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { uniqueSlug } from '@/lib/slug';

type Product = {
  id: string;
  name: string;
  price: number;
  sale_price: number | null;
  stock: number;
  is_active: boolean;
  image_url: string | null;
  product_tags: { tag_id: string }[];
};
type Tag = { id: string; name: string };
type Msg = { type: 'ok' | 'error'; text: string } | null;

const BUCKET = 'product-images';
const MAX_IMAGE = 5 * 1024 * 1024;

export default function Products() {
  const supabase = getSupabase();
  const [items, setItems] = useState<Product[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [sale, setSale] = useState('');
  const [stock, setStock] = useState('');
  const [desc, setDesc] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [image, setImage] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTags, setEditTags] = useState<string[]>([]);

  const tagName = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);
  const missingTag = items.filter((p) => !p.product_tags.length).length;

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('products')
      .select('id,name,price,sale_price,stock,is_active,image_url,product_tags(tag_id)')
      .order('created_at', { ascending: false });
    if (error) setMsg({ type: 'error', text: error.message });
    setItems((data as Product[]) || []);
    const { data: t } = await supabase.from('tags').select('id,name').order('name');
    setTags(t || []);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    let uploadedPath: string | null = null;
    let createdId: string | null = null;
    try {
      const priceNum = Number(price);
      const saleNum = sale.trim() ? Number(sale) : null;
      const stockNum = Number(stock);
      if (!selected.length) throw new Error('Mỗi sản phẩm phải có ít nhất 1 hashtag.');
      if (!Number.isInteger(stockNum) || stockNum < 0) throw new Error('Tồn kho phải là số nguyên không âm.');
      if (saleNum !== null && saleNum >= priceNum) throw new Error('Giá khuyến mãi phải nhỏ hơn giá bán.');
      if (image && image.size > MAX_IMAGE) throw new Error('Ảnh tối đa 5MB.');

      let image_url: string | null = null;
      if (image) {
        const ext = (image.name.split('.').pop() || 'jpg').toLowerCase();
        uploadedPath = `products/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .upload(uploadedPath, image, { upsert: false, contentType: image.type });
        if (upErr) throw upErr;
        image_url = supabase.storage.from(BUCKET).getPublicUrl(uploadedPath).data.publicUrl;
      }

      const { data, error } = await supabase
        .from('products')
        .insert({
          name: name.trim(),
          slug: uniqueSlug(name),
          price: priceNum,
          sale_price: saleNum,
          stock: stockNum,
          description: desc.trim() || null,
          image_url,
        })
        .select('id')
        .single();
      if (error) throw error;
      createdId = data.id;

      const { error: e2 } = await supabase
        .from('product_tags')
        .insert(selected.map((tag_id) => ({ product_id: data.id, tag_id })));
      if (e2) throw e2;

      setName(''); setPrice(''); setSale(''); setStock(''); setDesc('');
      setSelected([]); setImage(null); setFileKey((k) => k + 1);
      setMsg({ type: 'ok', text: 'Đã thêm sản phẩm.' });
      await load();
    } catch (err: any) {
      // Hoàn tác: không để lại sản phẩm thiếu tag hoặc ảnh mồ côi
      if (createdId) {
        await supabase.from('products').delete().eq('id', createdId);
      }
      if (uploadedPath) await supabase.storage.from(BUCKET).remove([uploadedPath]);
      setMsg({ type: 'error', text: err.message || 'Có lỗi xảy ra' });
    } finally {
      setBusy(false);
    }
  }

  async function edit(p: Product) {
    const newPrice = window.prompt('Giá bán mới (VNĐ):', String(p.price));
    if (newPrice === null) return;
    const newSale = window.prompt('Giá khuyến mãi (để trống nếu không có):', p.sale_price != null ? String(p.sale_price) : '');
    if (newSale === null) return;
    const newStock = window.prompt('Số lượng tồn kho:', String(p.stock));
    if (newStock === null) return;

    const priceNum = Number(newPrice);
    const saleNum = newSale.trim() ? Number(newSale) : null;
    const stockNum = Number(newStock);
    if (!Number.isFinite(priceNum) || priceNum < 0 || !Number.isInteger(stockNum) || stockNum < 0 ||
        (saleNum !== null && (!Number.isFinite(saleNum) || saleNum < 0 || saleNum >= priceNum))) {
      setMsg({ type: 'error', text: 'Giá trị không hợp lệ (giá KM phải nhỏ hơn giá bán, tồn kho là số nguyên ≥ 0).' });
      return;
    }
    const { error } = await supabase
      .from('products')
      .update({ price: priceNum, sale_price: saleNum, stock: stockNum })
      .eq('id', p.id);
    setMsg(error ? { type: 'error', text: error.message } : { type: 'ok', text: 'Đã cập nhật sản phẩm.' });
    load();
  }

  function startEditTags(p: Product) {
    setEditingId(p.id);
    setEditTags(p.product_tags.map((x) => x.tag_id));
  }

  async function saveTags(p: Product) {
    if (!editTags.length) {
      setMsg({ type: 'error', text: 'Mỗi sản phẩm phải có ít nhất 1 hashtag.' });
      return;
    }
    const old = p.product_tags.map((x) => x.tag_id);
    const toAdd = editTags.filter((id) => !old.includes(id));
    const toRemove = old.filter((id) => !editTags.includes(id));

    // Thêm trước, xóa sau để sản phẩm không bao giờ rơi vào trạng thái không có tag
    if (toAdd.length) {
      const { error } = await supabase.from('product_tags').insert(toAdd.map((tag_id) => ({ product_id: p.id, tag_id })));
      if (error) { setMsg({ type: 'error', text: error.message }); return; }
    }
    if (toRemove.length) {
      const { error } = await supabase.from('product_tags').delete().eq('product_id', p.id).in('tag_id', toRemove);
      if (error) { setMsg({ type: 'error', text: error.message }); return; }
    }
    setEditingId(null);
    setMsg({ type: 'ok', text: 'Đã cập nhật hashtag.' });
    load();
  }

  async function toggleActive(p: Product) {
    const { error } = await supabase.from('products').update({ is_active: !p.is_active }).eq('id', p.id);
    setMsg(error ? { type: 'error', text: error.message } : { type: 'ok', text: p.is_active ? 'Đã ẩn sản phẩm.' : 'Đã hiện sản phẩm.' });
    load();
  }

  async function remove(p: Product) {
    if (!confirm(`Xóa "${p.name}"?`)) return;
    const { error } = await supabase.from('products').delete().eq('id', p.id);
    if (error) {
      setMsg({ type: 'error', text: error.message });
      return;
    }
    const marker = `/${BUCKET}/`;
    const i = p.image_url ? p.image_url.indexOf(marker) : -1;
    if (p.image_url && i >= 0) {
      const path = decodeURIComponent(p.image_url.slice(i + marker.length).split('?')[0]);
      await supabase.storage.from(BUCKET).remove([path]);
    }
    setMsg({ type: 'ok', text: 'Đã xóa sản phẩm.' });
    load();
  }

  return (
    <>
      <div className="eyebrow">CATALOG MANAGEMENT</div>
      <h1>Quản lý sản phẩm</h1>

      <div className="panel" style={{ padding: 20, marginBottom: 20 }}>
        <h3>Thêm sản phẩm</h3>
        <form onSubmit={add}>
          <div className="field">
            <label>Tên sản phẩm *</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: MG Freedom Gundam 2.0" />
          </div>
          <div className="grid">
            <div className="field">
              <label>Giá bán (VNĐ) *</label>
              <input type="number" min="0" required value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            <div className="field">
              <label>Giá khuyến mãi (không bắt buộc)</label>
              <input type="number" min="0" value={sale} onChange={(e) => setSale(e.target.value)} />
            </div>
            <div className="field">
              <label>Số lượng tồn kho *</label>
              <input type="number" min="0" step="1" required value={stock} onChange={(e) => setStock(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label>Mô tả</label>
            <textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </div>
          <div className="field">
            <label>Ảnh sản phẩm (JPG, PNG, WebP, tối đa 5MB)</label>
            <input key={fileKey} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImage(e.target.files?.[0] || null)} />
          </div>
          <div className="field">
            <label>Hashtag * (chọn ít nhất 1)</label>
            <div className="row">
              {tags.map((t) => (
                <label key={t.id} style={{ fontWeight: 400 }}>
                  <input
                    type="checkbox"
                    checked={selected.includes(t.id)}
                    onChange={(e) => setSelected((old) => (e.target.checked ? [...old, t.id] : old.filter((x) => x !== t.id)))}
                  />{' '}
                  #{t.name}
                </label>
              ))}
              {!tags.length && <span className="muted">Chưa có hashtag nào. Hãy tạo ở mục Hashtag trước.</span>}
            </div>
          </div>
          {msg && <p className={`notice ${msg.type === 'ok' ? 'success' : ''}`}>{msg.text}</p>}
          <button className="btn" disabled={busy || !tags.length}>{busy ? 'Đang lưu...' : 'Thêm sản phẩm'}</button>
        </form>
      </div>

      <div className="between"><h3>Danh sách sản phẩm ({items.length})</h3></div>
      {missingTag > 0 && (
        <p className="notice" style={{ marginBottom: 12 }}>
          Có {missingTag} sản phẩm chưa có hashtag. Bấm "Sửa hashtag" để bổ sung, khách sẽ không lọc được các sản phẩm này theo tag.
        </p>
      )}
      <div className="panel tablewrap">
        <table className="table">
          <thead>
            <tr><th></th><th>Tên</th><th>Hashtag</th><th>Giá</th><th>Giá KM</th><th>Tồn kho</th><th>Trạng thái</th><th></th></tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <Fragment key={p.id}>
                <tr>
                  <td>
                    {p.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="thumb" src={p.image_url} alt={p.name} />
                    ) : null}
                  </td>
                  <td>{p.name}</td>
                  <td>
                    {p.product_tags.length
                      ? p.product_tags.map((x) => <span className="tag" key={x.tag_id}>#{tagName.get(x.tag_id) ?? '?'}</span>)
                      : <span style={{ color: '#b42318', fontWeight: 700 }}>Thiếu tag</span>}
                  </td>
                  <td>{p.price.toLocaleString('vi-VN')}đ</td>
                  <td>{p.sale_price != null ? p.sale_price.toLocaleString('vi-VN') + 'đ' : '—'}</td>
                  <td>{p.stock}</td>
                  <td>{p.is_active ? 'Đang bán' : 'Ẩn'}</td>
                  <td>
                    <div className="row">
                      <button className="btn secondary" onClick={() => edit(p)}>Sửa giá/kho</button>
                      <button className="btn secondary" onClick={() => startEditTags(p)}>Sửa hashtag</button>
                      <button className="btn secondary" onClick={() => toggleActive(p)}>{p.is_active ? 'Ẩn' : 'Hiện'}</button>
                      <button className="btn danger" onClick={() => remove(p)}>Xóa</button>
                    </div>
                  </td>
                </tr>
                {editingId === p.id && (
                  <tr>
                    <td colSpan={8} style={{ whiteSpace: 'normal', background: '#f6f8fc' }}>
                      <div className="row">
                        {tags.map((t) => (
                          <label key={t.id} style={{ fontWeight: 400 }}>
                            <input
                              type="checkbox"
                              checked={editTags.includes(t.id)}
                              onChange={(e) => setEditTags((old) => (e.target.checked ? [...old, t.id] : old.filter((x) => x !== t.id)))}
                            />{' '}
                            #{t.name}
                          </label>
                        ))}
                        <button className="btn" onClick={() => saveTags(p)}>Lưu hashtag</button>
                        <button className="btn secondary" onClick={() => setEditingId(null)}>Hủy</button>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {!items.length && <tr><td colSpan={8} className="muted">Chưa có sản phẩm nào.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
