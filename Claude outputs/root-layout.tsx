import './globals.css';
import SeasonFx from '@/components/SeasonFx';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'List Order',
  description: 'Cửa hàng mô hình lắp ráp và Gunpla',
};

// Mặc định giao diện TỐI. Khách chọn giao diện sáng (nút ☾/☀ ở trang shop) thì nhớ lại.
// Trang admin luôn tối. Chạy trước khi trang hiện ra để không bị nháy màu.
const themeScript = `try{var t=localStorage.getItem('theme');var a=location.pathname.indexOf('/admin')===0;document.documentElement.setAttribute('data-theme',t==='light'&&!a?'light':'dark')}catch(e){document.documentElement.setAttribute('data-theme','dark')}`;
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}
        <SeasonFx /></body>
    </html>
  );
}
