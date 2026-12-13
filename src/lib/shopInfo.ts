// Thông tin hiện ở chân trang. Mục nào để trống '' thì tự ẩn.
export const SHOP_INFO = {
  zalo: 'https://zalo.me/g/3qlgvjwggg8wahc8rrgu', // link NHÓM Zalo báo hàng (dán link nhóm khác vào đây nếu cần đổi)
  facebook: 'https://www.facebook.com/profile.php?id=100010954092804',
  phone: '',     // ví dụ: '0901 234 567'
  address: '',   // ví dụ: '123 Đường ABC, Hải Dương'
  hours: '',     // ví dụ: '8:00 – 21:00 hằng ngày'
  shipping: '',  // ví dụ: 'Giao toàn quốc qua GHTK / Viettel Post, được kiểm tra hàng trước khi thanh toán'
  payment: '',   // ví dụ: 'Chuyển khoản hoặc thanh toán khi nhận hàng (COD)'
};

// Link nhắn tin riêng (không bắt buộc), ví dụ https://m.me/ten-page, đặt trong .env.local
export const CONTACT_URL = process.env.NEXT_PUBLIC_CONTACT_URL;

// 4 tag ưu tiên ở đầu menu (màu và hiệu ứng riêng), đúng thứ tự này. Các tag còn lại xếp theo số sản phẩm.
export const PRIORITY_TAGS = ['HG', 'RG', 'MG', 'PG', 'RD', 'MB'];

export type Contact = { label: string; url: string };

// Các nút "Nhắn shop" hiện ở giỏ hàng và trang sản phẩm
export const CONTACTS: Contact[] = [
  CONTACT_URL ? { label: 'Nhắn shop', url: CONTACT_URL } : null,
  SHOP_INFO.zalo && SHOP_INFO.zalo !== CONTACT_URL ? { label: 'Vào nhóm Zalo báo hàng', url: SHOP_INFO.zalo } : null,
  SHOP_INFO.facebook && SHOP_INFO.facebook !== CONTACT_URL ? { label: 'Nhắn qua Messenger', url: SHOP_INFO.facebook } : null,
].filter((c): c is Contact => c !== null);

// Messenger (m.me) cho phép gắn sẵn nội dung tin nhắn, link Facebook được đổi sang m.me để làm được việc đó.
// Zalo không hỗ trợ gắn sẵn nội dung, nên khách sẽ dán danh sách đã được sao chép.
export function contactLink(url: string, text: string): string {
  try {
    const u = new URL(url);
    if (u.hostname === 'm.me') {
      u.searchParams.set('text', text);
      return u.toString();
    }
    if (u.hostname === 'facebook.com' || u.hostname.endsWith('.facebook.com')) {
      const id = u.pathname.startsWith('/profile.php') ? u.searchParams.get('id') : u.pathname.split('/').filter(Boolean)[0];
      if (id) {
        const m = new URL(`https://m.me/${id}`);
        m.searchParams.set('text', text);
        return m.toString();
      }
    }
    return u.toString();
  } catch {
    return url;
  }
}