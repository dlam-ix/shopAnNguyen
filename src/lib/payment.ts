// ====== THÔNG TIN THANH TOÁN: chỉ cần sửa file này ======
export const PAYMENT = {
  bankName: 'MB Bank',
  accountNumber: '0962854821',  // số tài khoản
  accountName: 'NGUYEN DUY TRUONG AN',
  vietqrBank: 'MB',             // mã ngân hàng cho VietQR
  qrImage: '/qr.png',           // ảnh QR của bạn (đặt trong thư mục public/), dùng khi chưa điền vietqrBank
};

// Khách cọc bao nhiêu phần tổng đơn trước (0.5 = 1/2). Phần còn lại trả khi hàng về.
export const DEPOSIT_RATE = 0.5;
export const depositOf = (total: number) => Math.round(total * DEPOSIT_RATE);

// Hai cách thanh toán khách chọn ở trang /checkout:
//  full = cọc đủ 100%, half = cọc 1/2, phần còn lại trả khi hàng về
export type Plan = 'full' | 'half';
export const amountFor = (plan: Plan, total: number) => (plan === 'full' ? total : depositOf(total));

export const CHECKOUT_KEY = 'list-order-checkout';

// Mã đơn ngắn để khách ghi vào nội dung chuyển khoản, shop đối chiếu cho dễ
export function newOrderCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return 'LO' + s;
}

// Nội dung chuyển khoản = tên ngắn của mẫu khách mua (không dấu, tối đa 25 ký tự theo giới hạn của ngân hàng).
// Nhiều món thì lấy món đầu rồi thêm " +N". Ví dụ: "MG Freedom Gundam 2 0 +2"
export function transferNote(items: { name: string }[]): string {
  const clean = (t: string) =>
    t.replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const MAX = 25;
  const names = items.map((i) => clean(i.name)).filter(Boolean);
  if (!names.length) return 'THANH TOAN';
  const suffix = names.length > 1 ? ` +${names.length - 1}` : '';
  const room = MAX - suffix.length;
  let name = names[0];
  if (name.length > room) {
    const cut = name.slice(0, room);
    const sp = cut.lastIndexOf(' ');
    name = (sp >= 8 ? cut.slice(0, sp) : cut).trim();
  }
  return name + suffix;
}

// Ảnh QR có sẵn số tiền + nội dung (VietQR). Chưa cấu hình ngân hàng thì dùng ảnh QR tĩnh của shop.
export function qrUrl(total: number, note: string): string {
  const { vietqrBank, accountNumber, accountName, qrImage } = PAYMENT;
  if (!vietqrBank || !accountNumber) return qrImage;
  const q = new URLSearchParams({ amount: String(total), addInfo: note });
  if (accountName) q.set('accountName', accountName);
  return `https://img.vietqr.io/image/${vietqrBank}-${accountNumber}-compact2.png?${q.toString()}`;
}