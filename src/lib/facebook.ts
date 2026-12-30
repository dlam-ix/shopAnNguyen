/** Chuẩn hóa link Facebook khách nhập; trả về null nếu không phải link Facebook/Messenger. */
export function cleanFb(raw: string): string | null {
  let v = raw.trim();
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v.replace(/^\/+/, '');
  try {
    const u = new URL(v);
    const h = u.hostname.toLowerCase().replace(/^(www\.|m\.|mbasic\.|web\.)/, '');
    if (!['facebook.com', 'fb.com', 'fb.me', 'messenger.com', 'm.me'].includes(h)) return null;
    if (u.pathname.length <= 1 && !u.search) return null; // chỉ có tên miền, chưa có trang cá nhân
    return u.toString().slice(0, 300);
  } catch {
    return null;
  }
}
