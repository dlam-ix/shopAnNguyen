import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'List Order',
  description: 'Cửa hàng mô hình lắp ráp và Gunpla',
};

// Chạy trước khi trang hiện ra để không bị nháy sáng khi người dùng đã chọn giao diện tối
// Khách chưa chọn giao diện thì theo cài đặt sáng/tối của thiết bị
const themeScript = `try{var t=localStorage.getItem('theme');if(t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.setAttribute('data-theme','dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
