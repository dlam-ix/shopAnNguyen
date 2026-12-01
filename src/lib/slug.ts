/** "Đồ chơi Gundam" -> "do-choi-gundam" (xử lý cả chữ đ/Đ). */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** Slug sản phẩm có hậu tố ngẫu nhiên để không bao giờ trùng (cột slug là unique). */
export function uniqueSlug(text: string): string {
  const base = slugify(text) || 'san-pham';
  return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}
