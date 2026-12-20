import { CHECKOUT_KEY } from '@/lib/payment';

// Đơn shop đã xác nhận (đã cọc / trả đủ / hoàn tất)
export const CONFIRMED = ['deposited', 'paid', 'done'];

export type SnapItem = { name: string; price: number; qty: number };

export function readSnapshot(): { code: string; items: SnapItem[] } | null {
  try {
    const d = JSON.parse(localStorage.getItem(CHECKOUT_KEY) || 'null');
    return d && typeof d.code === 'string' && Array.isArray(d.items) ? d : null;
  } catch {
    return null;
  }
}

export async function fetchStatus(code: string): Promise<string | null> {
  try {
    const res = await fetch(`/api/orders/status?code=${encodeURIComponent(code)}`, { cache: 'no-store' });
    const j = await res.json().catch(() => null);
    return res.ok ? (j?.status ?? null) : null;
  } catch {
    return null;
  }
}

export const itemsSig = (list: SnapItem[]) => list.map((i) => `${i.name}|${i.price}|${i.qty}`).sort().join(';');
