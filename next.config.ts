import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  // Cho phép mở bản dev từ điện thoại cùng mạng Wi-Fi (http://192.168.x.x:3000)
  allowedDevOrigins: ['192.168.*.*'],
};
export default nextConfig;
