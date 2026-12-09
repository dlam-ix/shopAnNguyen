'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { slugify } from '@/lib/slug';

type Tag = { id: string; name: string; slug: string; group_name: string | null };
type Msg = { type: 'ok' | 'error'; text: string } | null;

const NEED_COLUMN =
  'Chưa có cột group_name. Chạy trong Supabase SQL Editor: alter table public.tags add column if not exists group_name text;';

export default function Tags() {
  const s = getSupabase();
  const [name, setName] = useState('');
  const [group, setGroup] = useState('');
  const [items, setItems] = useState<Tag[]>([]);
  const [msg, setMsg] = useState<Msg>(null);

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
  }, [s]);

  useEffect(() => { load(); }, [load]);

  const groupNames = useMemo(
    () => Array.from(new Set(items.map((t) => t.group_name).filter(Boolean) as string[])).sort(),
    [items],
  );
  const grouped = useMemo(() => {
    const map = new Map<string, Tag[]>();
    for (const t of items) {
      const g = t.group_name || 'Chưa có nhóm';
      map.set(g, [...(map.get(g) || []), t]);
    }
    return Array.from(map.entries()).sort(([a], [b]) =>
      a === 'Chưa có nhóm' ? 1 : b === 'Chưa có nhóm' ? -1 : a.localeCompare(b, 'vi'),
    );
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
        <h3 style={{ margin: '0 0 16px' }}>Hashtag hiện có ({items.length})</h3>
        {grouped.map(([g, list]) => (
          <div key={g} style={{ marginBottom: 18 }}>
            <div className="ad-group">{g}</div>
            <div className="row" style={{ gap: 4 }}>
              {list.map((t) => (
                <span className="tag" key={t.id}>
                  #{t.name}{' '}
                  <button className="iconbtn" onClick={() => changeGroup(t)} title="Đổi nhóm" aria-label={'Đổi nhóm ' + t.name}>✎</button>
                  <button className="iconbtn" onClick={() => del(t)} aria-label={'Xóa ' + t.name}>×</button>
                </span>
              ))}
            </div>
          </div>
        ))}
        {!items.length && <span className="muted">Chưa có hashtag nào.</span>}
      </div>
    </>
  );
}
