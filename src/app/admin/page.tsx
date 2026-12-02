'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase';

export default function Dashboard() {
  const [products, setProducts] = useState<number | null>(null);
  const [tags, setTags] = useState<number | null>(null);
  const [hidden, setHidden] = useState<number | null>(null);

  useEffect(() => {
    const s = getSupabase();
    s.from('products').select('*', { count: 'exact', head: true }).then(({ count, error }) => {
      if (error) console.error(error);
      setProducts(count ?? 0);
    });
    s.from('tags').select('*', { count: 'exact', head: true }).then(({ count, error }) => {
      if (error) console.error(error);
      setTags(count ?? 0);
    });
    s.from('products').select('*', { count: 'exact', head: true }).eq('is_active', false).then(({ count, error }) => {
      if (error) console.error(error);
      setHidden(count ?? 0);
    });
  }, []);

  return (
    <>
      <h1>Tổng quan</h1>
      <p className="ad-sub">Quản lý sản phẩm, giá bán và hashtag của List Order.</p>
      <div className="ad-stats">
        <div className="panel ad-stat"><p>Sản phẩm</p><strong>{products ?? '…'}</strong></div>
        <div className="panel ad-stat"><p>Hashtag</p><strong>{tags ?? '…'}</strong></div>
        <div className="panel ad-stat"><p>Đang ẩn</p><strong>{hidden ?? '…'}</strong></div>
      </div>
    </>
  );
}
