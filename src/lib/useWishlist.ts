'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getSupabase } from './supabase';

const GUEST_KEY = 'list-order-wish';

const readGuest = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(GUEST_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
const writeGuest = (ids: string[]) => {
  try { localStorage.setItem(GUEST_KEY, JSON.stringify(ids)); } catch { /* bỏ qua */ }
};

/**
 * Danh sách yêu thích. Đã đăng nhập thì lưu trên Supabase (xem được ở mọi thiết bị);
 * chưa đăng nhập (hoặc chưa chạy wishlist.sql) thì lưu tạm trong trình duyệt, khi đăng nhập sẽ tự gộp vào tài khoản.
 */
export function useWishlist() {
  const [ids, setIds] = useState<string[]>([]); // mới nhất ở đầu
  const [loaded, setLoaded] = useState(false);
  const uid = useRef<string | null>(null);
  const dbOk = useRef(false);

  const load = useCallback(async () => {
    const s = getSupabase();
    const { data } = await s.auth.getSession();
    const user = data.session?.user;
    uid.current = user?.id ?? null;
    dbOk.current = false;
    const guest = readGuest();
    if (!user) { setIds(guest); setLoaded(true); return; }

    const r = await s.from('wishlist').select('product_id').eq('user_id', user.id).order('created_at', { ascending: false });
    if (r.error) { // chưa có bảng wishlist: dùng bộ nhớ trình duyệt
      uid.current = null;
      setIds(guest);
      setLoaded(true);
      return;
    }
    dbOk.current = true;
    const mine = (r.data || []).map((x: any) => x.product_id as string);
    const extra = guest.filter((g) => !mine.includes(g));
    if (extra.length) {
      // gộp danh sách khách đã thả tim lúc chưa đăng nhập vào tài khoản
      await s.from('wishlist').upsert(extra.map((product_id) => ({ user_id: user.id, product_id })), { onConflict: 'user_id,product_id', ignoreDuplicates: true });
    }
    if (guest.length) writeGuest([]);
    setIds([...extra, ...mine]);
    setLoaded(true);
  }, []);

  useEffect(() => {
    load();
    let unsub: (() => void) | null = null;
    try {
      const { data } = getSupabase().auth.onAuthStateChange(() => { setTimeout(load, 0); });
      unsub = () => data.subscription.unsubscribe();
    } catch { /* thiếu env */ }
    return () => unsub?.();
  }, [load]);

  const has = useMemo(() => new Set(ids), [ids]);

  const toggle = useCallback(async (id: string) => {
    const on = !has.has(id);
    setIds((l) => (on ? [id, ...l.filter((x) => x !== id)] : l.filter((x) => x !== id)));
    if (uid.current && dbOk.current) {
      const s = getSupabase();
      const { error } = on
        ? await s.from('wishlist').upsert({ user_id: uid.current, product_id: id }, { onConflict: 'user_id,product_id', ignoreDuplicates: true })
        : await s.from('wishlist').delete().eq('user_id', uid.current).eq('product_id', id);
      if (error) setIds((l) => (on ? l.filter((x) => x !== id) : [id, ...l])); // lỗi thì trả lại như cũ
    } else {
      writeGuest(on ? [id, ...readGuest().filter((x) => x !== id)] : readGuest().filter((x) => x !== id));
    }
  }, [has]);

  return { ids, has, toggle, loaded, loggedIn: !!uid.current && dbOk.current };
}
