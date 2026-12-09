// Thông tin hiện ở chân trang. Mục nào để trống '' thì tự ẩn.
export const SHOP_INFO = {
  zalo: '',      // ví dụ: 'https://zalo.me/0901234567'
  facebook: '',  // ví dụ: 'https://facebook.com/ten-page'
  phone: '',     // ví dụ: '0901 234 567'
  address: '',   // ví dụ: '123 Đường ABC, Hải Dương'
  hours: '',     // ví dụ: '8:00 – 21:00 hằng ngày'
  shipping: '',  // ví dụ: 'Giao toàn quốc qua GHTK / Viettel Post, được kiểm tra hàng trước khi thanh toán'
  payment: '',   // ví dụ: 'Chuyển khoản hoặc thanh toán khi nhận hàng (COD)'
};

// Link nhắn tin của shop, ví dụ https://zalo.me/0901234567 hoặc https://m.me/ten-page (đặt trong .env.local)
export const CONTACT_URL = process.env.NEXT_PUBLIC_CONTACT_URL;

// Link m.me của Messenger cho phép gắn sẵn nội dung tin nhắn; các link khác (Zalo...) thì mở nguyên
export function contactLink(text: string): string | null {
  if (!CONTACT_URL) return null;
  try {
    const u = new URL(CONTACT_URL);
    if (u.hostname === 'm.me') u.searchParams.set('text', text);
    return u.toString();
  } catch {
    return CONTACT_URL;
  }
}
