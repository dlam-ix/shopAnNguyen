'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { uniqueSlug } from '@/lib/slug';

type Product = {
  id: string;
  name: string;
  price: number;
  is_active: boolean;
  image_url: string | null;
  product_tags: { tag_id: string }[];
};
type Tag = { id: string; name: string };
type Msg = { type: 'ok' | 'error'; text: string } | null;

const BUCKET = 'product-images';
const MAX_IMAGE = 5 * 1024 * 1024;

const norm = (s: string) =>
  s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
const errText = (e: unknown) => (e as { message?: string } | null)?.message || 'Có lỗi xảy ra';

export default function Products() {
  const supabase = getSupabase();
  const [items, setItems] = useState<Product[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const [search, setSearch] = useState('');

  // form thêm
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [desc, setDesc] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [image, setImage] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);

  // form sửa
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const tagName = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);
  const missingTag = items.filter((p) => !p.product_tags.length).length;
  const filtered = useMemo(() => {
    const q = norm(search.trim());
    return q ? items.filter((p) => norm(p.name).includes(q)) : items;
  }, [items, search]);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('products')
      .select('id,name,price,is_active,image_url,product_tags(tag_id)')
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
      if (!Number.isFinite(priceNum) || priceNum < 0) throw new Error('Giá bán không hợp lệ.');
      if (!selected.length) throw new Error('Mỗi sản phẩm phải có ít nhất 1 hashtag.');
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
          stock: 0, // cột này trong DB vẫn bắt buộc nhưng không còn dùng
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

      setName(''); setPrice(''); setDesc('');
      setSelected([]); setImage(null); setFileKey((k) => k + 1);
      setMsg({ type: 'ok', text: 'Đã thêm sản phẩm.' });
      await load();
    } catch (err) {
      // Hoàn tác: không để lại sản phẩm thiếu tag hoặc ảnh mồ côi
      if (createdId) await supabase.from('products').delete().eq('id', createdId);
      if (uploadedPath) await supabase.storage.from(BUCKET).remove([uploadedPath]);
      setMsg({ type: 'error', text: errText(err) });
    } finally {
      setBusy(false);
    }
  }

  function startEdit(p: Product) {
    setEditingId(p.id);
    setEditName(p.name);
    setEditPrice(String(p.price));
    setEditTags(p.product_tags.map((x) => x.tag_id));
  }

  async function saveEdit(p: Product) {
    const newName = editName.trim();
    const priceNum = Number(editPrice);
    if (!newName) return setMsg({ type: 'error', text: 'Tên sản phẩm không được để trống.' });
    if (!editPrice.trim() || !Number.isFinite(priceNum) || priceNum < 0)
      return setMsg({ type: 'error', text: 'Giá bán không hợp lệ.' });
    if (!editTags.length) return setMsg({ type: 'error', text: 'Mỗi sản phẩm phải có ít nhất 1 hashtag.' });

    setSaving(true);
    try {
      if (newName !== p.name || priceNum !== p.price) {
        const { error } = await supabase.from('products').update({ name: newName, price: priceNum }).eq('id', p.id);
        if (error) throw error;
      }
      const old = p.product_tags.map((x) => x.tag_id);
      const toAdd = editTags.filter((id) => !old.includes(id));
      const toRemove = old.filter((id) => !editTags.includes(id));
      // Thêm trước, xóa sau để sản phẩm không bao giờ rơi vào trạng thái không có tag
      if (toAdd.length) {
        const { error } = await supabase.from('product_tags').insert(toAdd.map((tag_id) => ({ product_id: p.id, tag_id })));
        if (error) throw error;
      }
      if (toRemove.length) {
        const { error } = await supabase.from('product_tags').delete().eq('product_id', p.id).in('tag_id', toRemove);
        if (error) throw error;
      }
      setEditingId(null);
      setMsg({ type: 'ok', text: 'Đã lưu thay đổi.' });
      await load();
    } catch (err) {
      setMsg({ type: 'error', text: errText(err) });
    } finally {
      setSaving(false);
    }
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
      <div className="ad-head">
        <div>
          <h1>Sản phẩm</h1>
          <p className="ad-sub" style={{ margin: 0 }}>{items.length} sản phẩm</p>
        </div>
        <button className="btn" onClick={() => setShowAdd((v) => !v)}>
          {showAdd ? 'Đóng' : '＋ Thêm sản phẩm'}
        </button>
      </div>

      {msg && <p className={`notice ${msg.type === 'ok' ? 'success' : ''}`} style={{ marginBottom: 14 }}>{msg.text}</p>}

      {showAdd && (
        <div className="panel" style={{ padding: 20, marginBottom: 20 }}>
          <form onSubmit={add}>
            <div className="ad-formrow">
              <div className="field">
                <label>Tên sản phẩm *</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: MG Freedom Gundam 2.0" />
              </div>
              <div className="field">
                <label>Giá bán (VNĐ) *</label>
                <input type="number" min="0" required value={price} onChange={(e) => setPrice(e.target.value)} />
              </div>
            </div>
            <div className="field">
              <label>Mô tả</label>
              <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
            </div>
            <div className="field">
              <label>Ảnh sản phẩm (JPG, PNG, WebP, tối đa 5MB)</label>
              <input key={fileKey} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImage(e.target.files?.[0] || null)} />
            </div>
            <div className="field">
              <label>Hashtag * (chọn ít nhất 1)</label>
              <div className="ad-chips">
                {tags.map((t) => (
                  <button
                    type="button"
                    key={t.id}
                    className={`chip ${selected.includes(t.id) ? 'active' : ''}`}
                    onClick={() => setSelected((old) => toggle(old, t.id))}
                  >
                    #{t.name}
                  </button>
                ))}
                {!tags.length && <span className="muted">Chưa có hashtag nào. Hãy tạo ở mục Hashtag trước.</span>}
              </div>
            </div>
            <button className="btn" disabled={busy || !tags.length}>{busy ? 'Đang lưu...' : 'Thêm sản phẩm'}</button>
          </form>
        </div>
      )}

      {missingTag > 0 && (
        <p className="notice" style={{ marginBottom: 14 }}>
          Có {missingTag} sản phẩm chưa có hashtag. Bấm "Sửa" để bổ sung, khách sẽ không lọc được các sản phẩm này theo tag.
        </p>
      )}

      <div className="ad-bar">
        <input
          className="ad-input grow"
          placeholder="Tìm sản phẩm theo tên..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="panel tablewrap">
        <table className="ad-table">
          <thead>
            <tr><th></th><th>Sản phẩm</th><th>Giá</th><th>Trạng thái</th><th></th></tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <Fragment key={p.id}>
                <tr>
                  <td style={{ width: 64 }}>
                    {p.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="ad-thumb" src={p.image_url} alt={p.name} loading="lazy" />
                    ) : (
                      <div className="ad-thumb" />
                    )}
                  </td>
                  <td>
                    <div className="ad-name">{p.name}</div>
                    <div className="ad-tags">
                      {p.product_tags.length
                        ? p.product_tags.map((x) => <span className="tag" key={x.tag_id}>#{tagName.get(x.tag_id) ?? '?'}</span>)
                        : <span style={{ color: '#ef4444', fontWeight: 700, fontSize: 12 }}>Thiếu tag</span>}
                    </div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{p.price.toLocaleString('vi-VN')}đ</td>
                  <td>
                    <span className={`badge-st ${p.is_active ? 'on' : 'off'}`}>{p.is_active ? 'Đang bán' : 'Đã ẩn'}</span>
                  </td>
                  <td>
                    <div className="ad-actions">
                      <button className="btn secondary sm" onClick={() => startEdit(p)}>Sửa</button>
                      <button className="btn secondary sm" onClick={() => toggleActive(p)}>{p.is_active ? 'Ẩn' : 'Hiện'}</button>
                      <button className="btn danger sm" onClick={() => remove(p)}>Xóa</button>
                    </div>
                  </td>
                </tr>
                {editingId === p.id && (
                  <tr>
                    <td colSpan={5} className="ad-edit">
                      <form onSubmit={(e) => { e.preventDefault(); saveEdit(p); }}>
                        <div className="ad-formrow">
                          <div className="field">
                            <label>Tên sản phẩm</label>
                            <input value={editName} onChange={(e) => setEditName(e.target.value)} />
                          </div>
                          <div className="field">
                            <label>Giá bán (VNĐ)</label>
                            <input type="number" min="0" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} />
                          </div>
                        </div>
                        <div className="field">
                          <label>Hashtag (chọn ít nhất 1)</label>
                          <div className="ad-chips">
                            {tags.map((t) => (
                              <button
                                type="button"
                                key={t.id}
                                className={`chip ${editTags.includes(t.id) ? 'active' : ''}`}
                                onClick={() => setEditTags((old) => toggle(old, t.id))}
                              >
                                #{t.name}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="row">
                          <button className="btn sm" disabled={saving}>{saving ? 'Đang lưu...' : 'Lưu'}</button>
                          <button type="button" className="btn secondary sm" onClick={() => setEditingId(null)}>Hủy</button>
                        </div>
                      </form>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {!filtered.length && (
              <tr><td colSpan={5} className="muted" style={{ padding: 20 }}>{items.length ? 'Không tìm thấy sản phẩm phù hợp.' : 'Chưa có sản phẩm nào.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
