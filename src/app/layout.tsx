import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'List Order',
  description: 'Cửa hàng mô hình lắp ráp và Gunpla',
};

// Chạy trước khi trang hiện ra để không bị nháy sáng khi người dùng đã chọn giao diện tối
const themeScript = `try{if(localStorage.getItem('theme')==='dark')document.documentElement.setAttribute('data-theme','dark')}catch(e){}`;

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
