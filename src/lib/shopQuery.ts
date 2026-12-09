// Bộ lọc và số trang được lưu trên địa chỉ web (?tag=MG&page=2) để tải lại / gửi link vẫn đúng danh sách.

export type SortKey = 'new' | 'asc' | 'desc';
export type DealKey = '' | 'down' | 'changed';
export type ShopQuery = {
  q: string;
  tags: string[];
  min: string;
  max: string;
  sort: SortKey;
  deal: DealKey;
  page: number;
};

export const EMPTY_QUERY: ShopQuery = { q: '', tags: [], min: '', max: '', sort: 'new', deal: '', page: 1 };

type Raw = URLSearchParams | Record<string, string | string[] | undefined>;

function all(raw: Raw, key: string): string[] {
  if (raw instanceof URLSearchParams) return raw.getAll(key);
  const v = raw[key];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

export function parseQuery(raw: Raw): ShopQuery {
  const one = (k: string) => all(raw, k)[0] ?? '';
  const digits = (s: string) => (/^\d{1,12}$/.test(s) ? s : '');
  const sort = one('sort');
  const deal = one('deal');
  const page = parseInt(one('page'), 10);
  return {
    q: one('q').slice(0, 100),
    tags: Array.from(new Set(all(raw, 'tag').filter(Boolean))).slice(0, 20),
    min: digits(one('min')),
    max: digits(one('max')),
    sort: sort === 'asc' || sort === 'desc' ? sort : 'new',
    deal: deal === 'down' || deal === 'changed' ? deal : '',
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

export function buildQuery(q: ShopQuery): string {
  const p = new URLSearchParams();
  if (q.q) p.set('q', q.q);
  q.tags.forEach((t) => p.append('tag', t));
  if (q.min) p.set('min', q.min);
  if (q.max) p.set('max', q.max);
  if (q.sort !== 'new') p.set('sort', q.sort);
  if (q.deal) p.set('deal', q.deal);
  if (q.page > 1) p.set('page', String(q.page));
  const s = p.toString();
  return s ? `?${s}` : '';
}
