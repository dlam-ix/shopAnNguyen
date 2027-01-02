import './globals.css';
import SeasonFx from '@/components/SeasonFx';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  metadataBase: new URL('https://www.khogundamnhocuahilde.id.vn'),
  title: 'List Order',
  description: 'Cửa hàng mô hình lắp ráp và Gunpla',
  // Ảnh + chữ hiện ra khi dán link web vào Facebook / Zalo / Messenger
  openGraph: {
    type: 'website',
    siteName: 'Kho Gundam nhỏ của Hilde',
    title: 'Kho Gundam nhỏ của Hilde',
    description: 'Cửa hàng mô hình lắp ráp và Gunpla',
    url: '/',
    locale: 'vi_VN',
    images: [{ url: '/og.jpg', width: 1200, height: 630, alt: 'Kho Gundam nhỏ của Hilde' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Kho Gundam nhỏ của Hilde',
    description: 'Cửa hàng mô hình lắp ráp và Gunpla',
    images: ['/og.jpg'],
  },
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