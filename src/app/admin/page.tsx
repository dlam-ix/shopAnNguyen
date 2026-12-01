'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase';

export default function Dashboard() {
  const [products, setProducts] = useState<number | null>(null);
  const [tags, setTags] = useState<number | null>(null);
  const [lowStock, setLowStock] = useState<number | null>(null);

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
    s.from('products').select('*', { count: 'exact', head: true }).lte('stock', 5).then(({ count, error }) => {
      if (error) console.error(error);
      setLowStock(count ?? 0);
    });
  }, []);

  return (
    <>
      <div className="eyebrow">CONTROL CENTER</div>
      <h1>Tổng quan</h1>
      <p className="muted">Chào mừng đến với hệ thống quản trị List Order.</p>
      <div className="grid">
        <div className="panel" style={{ padding: 22 }}><p className="muted">Tổng sản phẩm</p><h2>{products ?? '…'}</h2></div>
        <div className="panel" style={{ padding: 22 }}><p className="muted">Hashtag</p><h2>{tags ?? '…'}</h2></div>
        <div className="panel" style={{ padding: 22 }}><p className="muted">Sắp hết hàng (≤ 5)</p><h2>{lowStock ?? '…'}</h2></div>
      </div>
      <div className="notice" style={{ marginTop: 20 }}>
        Giai đoạn hiện tại tập trung quản lý sản phẩm, giá bán, tồn kho và hashtag.
      </div>
    </>
  );
}