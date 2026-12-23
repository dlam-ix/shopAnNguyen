'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { revalidateShop } from '@/lib/revalidateShop';
import { getSupabase } from '@/lib/supabase';
import { uniqueSlug } from '@/lib/slug';
import { deleteImage, uploadImage } from '@/lib/imageApi';
import { fixName, PRODUCT_GROUP } from '@/lib/fixName';

type Product = {
  id: string;
  name: string;
  price: number;
  is_active: boolean;
  image_url: string | null;
  pinned_at?: string | null;
  product_tags: { tag_id: string }[];
};
type Tag = { id: string; name: string; group_name?: string | null };
type Msg = { type: 'ok' | 'error'; text: string } | null;

const MAX_IMAGE = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Nhập giá theo nghìn đồng cho nhanh: gõ 1270 -> 1.270.000đ. Gõ đủ số (từ 10000 trở lên) thì giữ nguyên.
const toVnd = (n: number) => (n > 0 && n < 10000 ? n * 1000 : n);
const vndText = (raw: string) => {
  const n = Number(raw);
  return raw.trim() && Number.isFinite(n) && n > 0 ? `= ${toVnd(n).toLocaleString('vi-VN')}đ` : '';
};

// Gom hashtag theo nhóm để chọn cho dễ: Dòng sản phẩm, Series, Hãng, Event... rồi các nhóm khác, "Chưa có nhóm" cuối
const GROUP_ORDER = ['Hãng', 'Dòng sản phẩm', 'Series', 'Event'];
function groupTags(tags: Tag[]): [string, Tag[]][] {
  const map = new Map<string, Tag[]>();
  for (const t of tags) {
    const g = t.group_name || 'Chưa có nhóm';
    map.set(g, [...(map.get(g) || []), t]);
  }
  const rank = (g: string) => (g === 'Chưa có nhóm' ? 1000 : GROUP_ORDER.indexOf(g) >= 0 ? GROUP_ORDER.indexOf(g) : 100);
  return Array.from(map.entries()).sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'vi'));
}

const norm = (s: string) =>
  s.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
const errText = (e: unknown) => (e as { message?: string } | null)?.message || 'Có lỗi xảy ra';
// Thu nhỏ ảnh còn tối đa 800px và lưu WebP, ảnh nhẹ đi nhiều lần mà nhìn gần như không đổi
const MAX_SIDE = 800;
async function compressImage(file: File): Promise<File> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/webp', 0.72));
  if (!blob || blob.size >= file.size) return file; // không nhẹ hơn thì giữ ảnh gốc
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.' + ext, { type: blob.type });
}

function useObjectUrl(file: File | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setUrl(null); return; }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

// Khung chọn ảnh: dán Ctrl+V (xử lý ở trang), kéo thả hoặc chọn file
function ImageDrop({ file, preview, current, clearLabel, onPick, onClear }: {
  file: File | null;
  preview: string | null;
  current?: string | null;
  clearLabel: string;
  onPick: (f: File | null | undefined) => void;
  onClear: () => void;
}) {
  const shown = preview || current || null;
  return (
    <div
      className="ad-drop"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); onPick(e.dataTransfer.files?.[0]); }}
    >
      {shown ? (
        <div className="ad-drop-prev">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown} alt="Ảnh sản phẩm" />
          <div className="ad-drop-meta">
            <span>{file ? `Ảnh mới · ${Math.round(file.size / 1024).toLocaleString('vi-VN')} KB` : 'Ảnh hiện tại'}</span>
            {file && <button type="button" className="btn secondary sm" onClick={onClear}>{clearLabel}</button>}
          </div>
        </div>
      ) : null}
      <p className="ad-drop-hint">
        {shown ? 'Muốn đổi ảnh: ' : 'Sao chép ảnh rồi '}nhấn <strong>Ctrl + V</strong> để dán vào đây, hoặc kéo thả ảnh vào khung này.
      </p>
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ''; }}
      />
    </div>
  );
}

export default function Products() {
  const supabase = getSupabase();
  const [items, setItems] = useState<Product[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  // tag thuộc nhóm "Dòng sản phẩm" -> tự viết HOA trong tên sản phẩm
  const productCodes = useMemo(() => tags.filter((t) => t.group_name === PRODUCT_GROUP).map((t) => t.name), [tags]);
  const [msg, setMsg] = useState<Msg>(null);
  const [search, setSearch] = useState('');
  const [filterTags, setFilterTags] = useState<string[]>([]); // lọc theo tag (chọn nhiều = phải có đủ)
  const [onlyNoTag, setOnlyNoTag] = useState(false);

  // form thêm
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [desc, setDesc] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [image, setImage] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  // form sửa
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editImage, setEditImage] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const tagGroups = useMemo(() => groupTags(tags), [tags]);
  const tagName = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);
  const missingTag = items.filter((p) => !p.product_tags.length).length;
  const filtered = useMemo(() => {
    const q = norm(search.trim());
    const pin = (p: Product) => (p.pinned_at ? new Date(p.pinned_at).getTime() : 0);
    return [...items].sort((a, b) => pin(b) - pin(a)).filter((p) => {
      if (q && !norm(p.name).includes(q)) return false;
      if (onlyNoTag) return !p.product_tags.length;
      if (filterTags.length) {
        const ids = p.product_tags.map((x) => x.tag_id);
        return filterTags.every((t) => ids.includes(t));
      }
      return true;
    });
  }, [items, search, filterTags, onlyNoTag]);

  const load = useCallback(async () => {
    // Supabase chỉ trả tối đa 1000 dòng mỗi lần -> tải từng trang rồi gộp
    const loadAll = async (cols: string) => {
      const all: any[] = [];
      for (let from = 0; from < 50000; from += 1000) {
        const r: any = await supabase
          .from('products')
          .select(cols)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, from + 999);
        if (r.error) return r;
        all.push(...(r.data || []));
        if (!r.data || r.data.length < 1000) break;
      }
      return { data: all, error: null };
    };
    let res: any = await loadAll('id,name,price,is_active,image_url,pinned_at,product_tags(tag_id)');
    if (res.error) {
      // chưa có cột pinned_at (chưa chạy pin.sql) thì vẫn tải danh sách như cũ
      res = await loadAll('id,name,price,is_active,image_url,product_tags(tag_id)');
    }
    if (res.error) setMsg({ type: 'error', text: res.error.message });
    setItems((res.data as Product[]) || []);
    const r1: any = await supabase.from('tags').select('id,name,group_name').order('name');
    let tagRows: any[] | null = r1.data;
    if (r1.error) {
      // chưa có cột group_name thì lấy bản không có nhóm
      const r2: any = await supabase.from('tags').select('id,name').order('name');
      tagRows = r2.data;
    }
    setTags((tagRows as Tag[]) || []);
    revalidateShop();
  }, [supabase]);

  useEffect(() => { load(); }, [load]);

  const pickImage = useCallback(async (f: File | null | undefined, target: 'add' | 'edit') => {
    if (!f) return;
    if (!ALLOWED_TYPES.includes(f.type)) {
      setMsg({ type: 'error', text: 'Chỉ nhận ảnh JPG, PNG hoặc WebP.' });
      return;
    }
    setMsg(null);
    let file = f;
    try {
      file = await compressImage(f);
    } catch {
      /* không nén được thì dùng ảnh gốc */
    }
    if (file !== f && file.size < f.size * 0.8) {
      const kb = (n: number) => Math.round(n / 1024).toLocaleString('vi-VN');
      setMsg({ type: 'ok', text: `Đã nén ảnh: ${kb(f.size)} KB → ${kb(file.size)} KB.` });
    }
    if (target === 'add') setImage(file);
    else setEditImage(file);
  }, []);

  const preview = useObjectUrl(image);
  const editPreview = useObjectUrl(editImage);

  // Dán ảnh bằng Ctrl+V: vào form sửa nếu đang sửa, không thì vào form thêm
  useEffect(() => {
    if (!showAdd && !editingId) return;
    const target = editingId ? 'edit' : 'add';
    const onPaste = (e: ClipboardEvent) => {
      const cd = e.clipboardData;
      if (!cd) return;
      const file =
        Array.from(cd.files).find((f) => f.type.startsWith('image/')) ||
        Array.from(cd.items).find((i) => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile();
      if (!file) return; // không có ảnh thì để trình duyệt dán chữ như bình thường
      // Đang gõ trong ô nhập mà clipboard có cả chữ (copy từ Excel/Word...) thì ưu tiên dán chữ
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && cd.types.includes('text/plain')) return;
      e.preventDefault();
      pickImage(file, target);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [showAdd, editingId, pickImage]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    let uploadedUrl: string | null = null;
    let createdId: string | null = null;
    try {
      const priceNum = toVnd(Number(price));
      if (!Number.isFinite(priceNum) || priceNum < 0) throw new Error('Giá bán không hợp lệ.');
      if (!selected.length) throw new Error('Mỗi sản phẩm phải có ít nhất 1 hashtag.');
      if (image && image.size > MAX_IMAGE) throw new Error('Ảnh tối đa 5MB.');

      let image_url: string | null = null;
      if (image) {
        image_url = await uploadImage(image);
        uploadedUrl = image_url;
      }

      const { data, error } = await supabase
        .from('products')
        .insert({
          name: fixName(name, productCodes),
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
      setSelected([]); setImage(null);
      setMsg({ type: 'ok', text: 'Đã thêm sản phẩm.' });
      await load();
    } catch (err) {
      // Hoàn tác: không để lại sản phẩm thiếu tag hoặc ảnh mồ côi
      if (createdId) await supabase.from('products').delete().eq('id', createdId);
      if (uploadedUrl) await deleteImage(uploadedUrl);
      setMsg({ type: 'error', text: errText(err) });
    } finally {
      setBusy(false);
    }
  }

  function startEdit(p: Product) {
    setShowAdd(false);
    setImage(null);
    setEditImage(null);
    setEditingId(p.id);
    setEditName(p.name);
    setEditPrice(String(p.price));
    setEditTags(p.product_tags.map((x) => x.tag_id));
  }

  async function saveEdit(p: Product) {
    const newName = fixName(editName, productCodes);
    // Giá không đổi thì giữ nguyên; chỉ nhân 1000 khi bạn gõ giá mới
    const priceNum = editPrice.trim() === String(p.price) ? p.price : toVnd(Number(editPrice));
    if (!newName) return setMsg({ type: 'error', text: 'Tên sản phẩm không được để trống.' });
    if (!editPrice.trim() || !Number.isFinite(priceNum) || priceNum < 0)
      return setMsg({ type: 'error', text: 'Giá bán không hợp lệ.' });
    if (!editTags.length) return setMsg({ type: 'error', text: 'Mỗi sản phẩm phải có ít nhất 1 hashtag.' });
    if (editImage && editImage.size > MAX_IMAGE) return setMsg({ type: 'error', text: 'Ảnh tối đa 5MB.' });

    setSaving(true);
    let uploadedUrl: string | null = null;
    let imageSaved = false;
    try {
      const update: Record<string, unknown> = {};
      if (newName !== p.name) update.name = newName;
      if (priceNum !== p.price) update.price = priceNum;
      if (editImage) {
        uploadedUrl = await uploadImage(editImage);
        update.image_url = uploadedUrl;
      }
      if (Object.keys(update).length) {
        const { error } = await supabase.from('products').update(update).eq('id', p.id);
        if (error) throw error;
        if (editImage) {
          imageSaved = true;
          // Sản phẩm đã trỏ sang ảnh mới, xóa ảnh cũ để không tốn dung lượng
          await deleteImage(p.image_url);
        }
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
      setEditImage(null);
      setMsg({ type: 'ok', text: 'Đã lưu thay đổi.' });
      await load();
    } catch (err) {
      // Chưa lưu được ảnh mới vào sản phẩm thì bỏ file vừa tải lên
      if (uploadedUrl && !imageSaved) await deleteImage(uploadedUrl);
      setMsg({ type: 'error', text: errText(err) });
    } finally {
      setSaving(false);
    }
  }

  // Ghim: sản phẩm nổi lên đầu trang khách (ghim sau nằm trên ghim trước). Bấm lần nữa để bỏ ghim.
  async function togglePin(p: Product) {
    const pinned_at = p.pinned_at ? null : new Date().toISOString();
    const { error } = await supabase.from('products').update({ pinned_at }).eq('id', p.id);
    if (error) {
      return setMsg({
        type: 'error',
        text: /pinned_at/.test(error.message) ? 'Chưa có cột pinned_at. Chạy file pin.sql trong Supabase → SQL Editor.' : error.message,
      });
    }
    setMsg({ type: 'ok', text: pinned_at ? `Đã ghim "${p.name}" lên đầu trang.` : 'Đã bỏ ghim.' });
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
    await deleteImage(p.image_url);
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
        <button className="btn" onClick={() => { setShowAdd((v) => !v); setEditingId(null); setEditImage(null); }}>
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
                <input type="number" onWheel={(e) => e.currentTarget.blur()} min="0" required value={price} onChange={(e) => setPrice(e.target.value)} placeholder="VD: gõ 1270 = 1.270.000đ" />
                {vndText(price) && <small className="muted">{vndText(price)}</small>}
              </div>
            </div>
            <div className="field">
              <label>Mô tả</label>
              <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
            </div>
            <div className="field">
              <label>Ảnh sản phẩm (JPG, PNG, WebP, tối đa 5MB)</label>
              <ImageDrop
                file={image}
                preview={preview}
                clearLabel="Xóa ảnh"
                onPick={(f) => pickImage(f, 'add')}
                onClear={() => setImage(null)}
              />
            </div>
            <div className="field">
              <label>Hashtag * (chọn ít nhất 1)</label>
              {tagGroups.map(([g, list]) => (
                <div key={g} style={{ marginBottom: 10 }}>
                  <div className="ad-group">{g}</div>
                  <div className="ad-chips">
                    {list.map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        className={`chip ${selected.includes(t.id) ? 'active' : ''}`}
                        onClick={() => setSelected((old) => toggle(old, t.id))}
                      >
                        #{t.name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {!tags.length && <span className="muted">Chưa có hashtag nào. Hãy tạo ở mục Hashtag trước.</span>}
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
        <select
          className="ad-input"
          value=""
          aria-label="Lọc theo tag"
          onChange={(e) => {
            const v = e.target.value;
            if (v === '__none') { setOnlyNoTag(true); setFilterTags([]); }
            else if (v) { setOnlyNoTag(false); setFilterTags((l) => (l.includes(v) ? l : [...l, v])); }
          }}
        >
          <option value="">Lọc theo tag...</option>
          <option value="__none">Chưa có tag ({missingTag})</option>
          {tagGroups.map(([g, list]) => (
            <optgroup key={g} label={g}>
              {list.map((t) => (
                <option key={t.id} value={t.id} disabled={filterTags.includes(t.id)}>{t.name}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      {(filterTags.length > 0 || onlyNoTag) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', margin: '0 0 12px' }}>
          {onlyNoTag && (
            <button type="button" className="btn secondary sm" onClick={() => setOnlyNoTag(false)}>Chưa có tag ✕</button>
          )}
          {filterTags.map((id) => (
            <button key={id} type="button" className="btn secondary sm" onClick={() => setFilterTags((l) => l.filter((x) => x !== id))}>
              {tagName.get(id) || id} ✕
            </button>
          ))}
          <button type="button" className="btn secondary sm" onClick={() => { setFilterTags([]); setOnlyNoTag(false); }}>Xóa lọc</button>
          <span className="muted">{filtered.length} sản phẩm</span>
        </div>
      )}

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
                      <button className="btn secondary sm" onClick={() => togglePin(p)} title="Đẩy lên đầu trang khách">
                        {p.pinned_at ? '📌 Bỏ ghim' : '📌 Ghim'}
                      </button>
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
                            <input type="number" onWheel={(e) => e.currentTarget.blur()} min="0" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} />
                            {editPrice.trim() !== String(p.price) && vndText(editPrice) && <small className="muted">{vndText(editPrice)}</small>}
                          </div>
                        </div>
                        <div className="field">
                          <label>Ảnh sản phẩm</label>
                          <ImageDrop
                            file={editImage}
                            preview={editPreview}
                            current={p.image_url}
                            clearLabel="Giữ ảnh cũ"
                            onPick={(f) => pickImage(f, 'edit')}
                            onClear={() => setEditImage(null)}
                          />
                        </div>
                        <div className="field">
                          <label>Hashtag (chọn ít nhất 1)</label>
                          {tagGroups.map(([g, list]) => (
                            <div key={g} style={{ marginBottom: 10 }}>
                              <div className="ad-group">{g}</div>
                              <div className="ad-chips">
                                {list.map((t) => (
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
                          ))}
                        </div>
                        <div className="row">
                          <button className="btn sm" disabled={saving}>{saving ? 'Đang lưu...' : 'Lưu'}</button>
                          <button type="button" className="btn secondary sm" onClick={() => { setEditingId(null); setEditImage(null); }}>Hủy</button>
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