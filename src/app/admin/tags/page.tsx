'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { revalidateShop } from '@/lib/revalidateShop';
import { getSupabase } from '@/lib/supabase';
import { slugify } from '@/lib/slug';

type Tag = { id: string; name: string; slug: string; group_name: string | null };
type Msg = { type: 'ok' | 'error'; text: string } | null;

// Thứ tự nhóm hiển thị (nhóm khác xếp sau theo A-Z, "Chưa có nhóm" luôn cuối)
const GROUP_ORDER = ['Hãng', 'Dòng sản phẩm', 'Series', 'Event'];
const NO_GROUP = 'Chưa có nhóm';

// Gợi ý xếp nhóm một lần bấm (chỉ áp cho hashtag CHƯA có nhóm). Tên so sánh không phân biệt hoa thường.
const SUGGEST: Record<string, string[]> = {
  'Dòng sản phẩm': ['HG', 'RG', 'MG', 'PG', 'SD', 'EG', 'RD', 'MB', 'FM', 'HGBC', 'MGEX', 'MGSD', 'PGU', 'MG VERKA', 'RE/100',
    '30MM', '30MF', '30MP', '30MS', '30MM-OPTION', 'FIGURE', 'FRS', 'GFF', 'MODEL KIT'],
  'Series': ['00', 'AGE', 'BD', 'BD:RISE', 'BF', 'BF:TRY', 'AFTER WARS X', 'G-SELF', 'GQUX', 'IBO', 'SEED', 'THUNDERBOLT',
    'TURN A', 'TWFM', 'UC', 'WING', 'MSV', 'GUNDAM BREAKER BATTLOUGE', 'BUILDMETAVERSE', 'AC6'],
  'Hãng': ['PBANDAI', 'KOTOBUKIYA', 'ICHIBANJI', 'GUNDAMBASE'],
};

const NEED_COLUMN =
  'Chưa có cột group_name. Chạy trong Supabase SQL Editor: alter table public.tags add column if not exists group_name text;';

export default function Tags() {
  const s = getSupabase();
  const [name, setName] = useState('');
  const [group, setGroup] = useState('');
  const [items, setItems] = useState<Tag[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [target, setTarget] = useState('');
  const [dragIds, setDragIds] = useState<string[]>([]);
  const [overGroup, setOverGroup] = useState<string | null>(null);

  const load = useCallback(async () => {
    let { data, error } = await s.from('tags').select('id,name,slug,group_name').order('name');
    if (error && error.message.includes('group_name')) {
      setMsg({ type: 'error', text: NEED_COLUMN });
      const r = await s.from('tags').select('id,name,slug').order('name');
      data = (r.data || []).map((t: any) => ({ ...t, group_name: null }));
      error = r.error;
    }
    if (error) setMsg({ type: 'error', text: error.message });
    setItems((data as Tag[]) || []);
    revalidateShop();
  }, [s]);

  useEffect(() => { load(); }, [load]);

  const groupNames = useMemo(
    () => Array.from(new Set(items.map((t) => t.group_name).filter(Boolean) as string[])).sort(),
    [items],
  );
  const grouped = useMemo(() => {
    const map = new Map<string, Tag[]>();
    for (const g of GROUP_ORDER) map.set(g, []);
    for (const t of items) {
      const g = t.group_name || 'Chưa có nhóm';
      map.set(g, [...(map.get(g) || []), t]);
    }
    const rank = (g: string) => (g === NO_GROUP ? 1000 : GROUP_ORDER.indexOf(g) >= 0 ? GROUP_ORDER.indexOf(g) : 100);
    return Array.from(map.entries()).sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'vi'));
  }, [items]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.replace(/^#/, '').trim();
    const slug = slugify(clean);
    if (!slug) {
      setMsg({ type: 'error', text: 'Tên hashtag không hợp lệ.' });
      return;
    }
    const row: Record<string, string> = { name: clean, slug };
    if (group.trim()) row.group_name = group.trim();
    const { error } = await s.from('tags').insert(row);
    if (error) {
      setMsg({
        type: 'error',
        text: error.code === '23505' ? 'Hashtag này đã tồn tại.' : error.message.includes('group_name') ? NEED_COLUMN : error.message,
      });
    } else {
      setMsg({ type: 'ok', text: 'Đã tạo hashtag.' });
      setName('');
    }
    load();
  }

  async function changeGroup(t: Tag) {
    const g = window.prompt(`Nhóm cho "${t.name}" (VD: Hãng, Dòng sản phẩm, Series). Để trống = bỏ nhóm:`, t.group_name || '');
    if (g === null) return;
    const { error } = await s.from('tags').update({ group_name: g.trim() || null }).eq('id', t.id);
    setMsg(error ? { type: 'error', text: error.message.includes('group_name') ? NEED_COLUMN : error.message } : { type: 'ok', text: 'Đã đổi nhóm.' });
    load();
  }

  async function rename(t: Tag) {
    const input = window.prompt(`Đổi tên hashtag "${t.name}" thành:`, t.name);
    if (input === null) return;
    const clean = input.replace(/^#/, '').trim();
    if (!clean || clean === t.name) return;
    const slug = slugify(clean);
    if (!slug) return setMsg({ type: 'error', text: 'Tên hashtag không hợp lệ.' });
    const { error } = await s.from('tags').update({ name: clean, slug }).eq('id', t.id);
    setMsg(error
      ? { type: 'error', text: error.code === '23505' ? 'Đã có hashtag trùng tên này.' : error.message }
      : { type: 'ok', text: `Đã đổi tên "${t.name}" → "${clean}".` });
    load();
  }

  // Kéo thả: thả vào khung nhóm nào thì chuyển các hashtag đang kéo vào nhóm đó
  async function dropOn(g: string) {
    const ids = dragIds;
    setDragIds([]);
    setOverGroup(null);
    if (!ids.length) return;
    const newGroup = g === NO_GROUP ? null : g;
    const moving = items.filter((t) => ids.includes(t.id) && (t.group_name || null) !== newGroup);
    if (!moving.length) return;
    const { error } = await s.from('tags').update({ group_name: newGroup }).in('id', moving.map((t) => t.id));
    if (error) return setMsg({ type: 'error', text: error.message.includes('group_name') ? NEED_COLUMN : error.message });
    setMsg({ type: 'ok', text: `Đã chuyển ${moving.length} hashtag vào "${g}".` });
    setSel([]);
    load();
  }

  function pick(id: string) {
    setSel((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));
  }

  // Chuyển nhiều hashtag đã chọn vào một nhóm (để trống = bỏ nhóm)
  async function moveSelected() {
    if (!sel.length) return;
    const g = target.trim();
    const { error } = await s.from('tags').update({ group_name: g || null }).in('id', sel);
    if (error) return setMsg({ type: 'error', text: error.message.includes('group_name') ? NEED_COLUMN : error.message });
    setMsg({ type: 'ok', text: g ? `Đã chuyển ${sel.length} hashtag vào nhóm "${g}".` : `Đã bỏ nhóm của ${sel.length} hashtag.` });
    setSel([]);
    setTarget('');
    load();
  }

  // Tự xếp nhóm theo gợi ý cho các hashtag chưa có nhóm
  async function autoGroup() {
    const plan: { g: string; ids: string[]; names: string[] }[] = [];
    for (const [g, names] of Object.entries(SUGGEST)) {
      const set = new Set(names.map((n) => n.toUpperCase()));
      const hit = items.filter((t) => !t.group_name && set.has(t.name.toUpperCase()));
      if (hit.length) plan.push({ g, ids: hit.map((t) => t.id), names: hit.map((t) => t.name) });
    }
    if (!plan.length) return setMsg({ type: 'ok', text: 'Không còn hashtag nào cần xếp theo gợi ý.' });
    const text = plan.map((x) => `• ${x.g} (${x.ids.length}): ${x.names.join(', ')}`).join('\n');
    if (!confirm(`Sẽ xếp nhóm như sau (chỉ hashtag chưa có nhóm):\n\n${text}\n\nĐồng ý?`)) return;
    let n = 0;
    for (const x of plan) {
      const { error } = await s.from('tags').update({ group_name: x.g }).in('id', x.ids);
      if (error) return setMsg({ type: 'error', text: error.message.includes('group_name') ? NEED_COLUMN : error.message });
      n += x.ids.length;
    }
    setMsg({ type: 'ok', text: `Đã xếp nhóm cho ${n} hashtag. Những hashtag còn lại bạn tự chọn rồi chuyển nhóm.` });
    load();
  }

  async function del(t: Tag) {
    if (!confirm(`Xóa hashtag ${t.name}?`)) return;
    const { error } = await s.from('tags').delete().eq('id', t.id);
    setMsg(error ? { type: 'error', text: error.message } : { type: 'ok', text: 'Đã xóa hashtag.' });
    load();
  }

  return (
    <>
      <h1>Hashtag</h1>
      <p className="ad-sub">Tạo nhãn và xếp vào nhóm (Hãng, Dòng sản phẩm, Series...) để khách lọc sản phẩm.</p>

      <div className="panel" style={{ padding: 18, marginBottom: 16 }}>
        <form onSubmit={add} className="ad-inline">
          <div className="field grow">
            <label>Tên hashtag</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: HG, MG, Bandai" />
          </div>
          <div className="field grow">
            <label>Nhóm (không bắt buộc)</label>
            <input list="tag-groups" value={group} onChange={(e) => setGroup(e.target.value)} placeholder="VD: Dòng sản phẩm" />
            <datalist id="tag-groups">{groupNames.map((g) => <option key={g} value={g} />)}</datalist>
          </div>
          <button className="btn">Tạo hashtag</button>
        </form>
        {msg && <p className={`notice ${msg.type === 'ok' ? 'success' : ''}`} style={{ marginTop: 12 }}>{msg.text}</p>}
      </div>

      <div className="panel" style={{ padding: 20 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Hashtag hiện có ({items.length})</h3>
          <button type="button" className="btn secondary sm" onClick={autoGroup}>Tự xếp nhóm theo gợi ý</button>
        </div>
        <p className="muted" style={{ margin: '0 0 14px', fontSize: 13 }}>
          Kéo hashtag thả vào khung nhóm để chuyển nhóm. Bấm vào hashtag để chọn nhiều cái rồi kéo cả loạt (hoặc dùng thanh Chuyển). ✎ đổi tên, 📁 đổi nhóm, × xóa.
        </p>
        {sel.length > 0 && (
          <div className="ad-inline" style={{ position: 'sticky', top: 8, zIndex: 5, padding: 12, marginBottom: 16, borderRadius: 12, background: '#1f2c4d', border: '1px solid #3b5bdb' }}>
            <div className="field grow" style={{ margin: 0 }}>
              <label>Đã chọn {sel.length} hashtag → chuyển vào nhóm</label>
              <input list="tag-groups2" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Chọn hoặc gõ tên nhóm (để trống = bỏ nhóm)" />
              <datalist id="tag-groups2">
                {Array.from(new Set([...GROUP_ORDER, ...groupNames])).map((g) => <option key={g} value={g} />)}
              </datalist>
            </div>
            <button type="button" className="btn" onClick={moveSelected}>Chuyển</button>
            <button type="button" className="btn secondary" onClick={() => setSel([])}>Bỏ chọn</button>
          </div>
        )}
        {grouped.map(([g, list]) => (
          <div
            key={g}
            onDragOver={(e) => { e.preventDefault(); if (overGroup !== g) setOverGroup(g); }}
            onDragLeave={() => setOverGroup((o) => (o === g ? null : o))}
            onDrop={(e) => { e.preventDefault(); dropOn(g); }}
            style={{
              marginBottom: 14,
              padding: 10,
              borderRadius: 12,
              border: overGroup === g ? '2px dashed #60a5fa' : '2px dashed transparent',
              background: overGroup === g ? 'rgba(59,91,219,.18)' : undefined,
              minHeight: 56,
            }}
          >
            <div className="ad-group">{g}</div>
            <div className="row" style={{ gap: 4 }}>
              {list.map((t) => (
                <span
                  className="tag"
                  key={t.id}
                  draggable
                  onDragStart={(e) => {
                    // đang chọn nhiều và kéo 1 cái trong đó → kéo cả loạt
                    setDragIds(sel.includes(t.id) ? sel : [t.id]);
                    e.dataTransfer.setData('text/plain', t.name);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => { setDragIds([]); setOverGroup(null); }}
                  style={{ cursor: 'grab', ...(sel.includes(t.id) ? { background: '#3b5bdb', color: '#fff', outline: '2px solid #a9c0ff' } : {}) }}
                >
                  <span onClick={() => pick(t.id)} style={{ cursor: 'pointer' }} title="Bấm để chọn, kéo để chuyển nhóm">#{t.name}</span>{' '}
                  <button className="iconbtn" onClick={() => rename(t)} title="Đổi tên" aria-label={'Đổi tên ' + t.name}>✎</button>
                  <button className="iconbtn" onClick={() => changeGroup(t)} title="Đổi nhóm" aria-label={'Đổi nhóm ' + t.name}>📁</button>
                  <button className="iconbtn" onClick={() => del(t)} aria-label={'Xóa ' + t.name}>×</button>
                </span>
              ))}
              {!list.length && <span className="muted" style={{ fontSize: 13 }}>Kéo hashtag vào đây</span>}
            </div>
          </div>
        ))}
        {!items.length && <span className="muted">Chưa có hashtag nào.</span>}
      </div>
    </>
  );
}