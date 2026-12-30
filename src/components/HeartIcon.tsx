/** Hình trái tim cân đối (đặc khi đã yêu thích). */
export default function HeartIcon({ filled, size = 20 }: { filled: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false"
      fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M12 20.8l-1.2-1.1C5.6 15 2.5 12.2 2.5 8.7 2.5 5.9 4.7 3.8 7.4 3.8c1.8 0 3.5.9 4.6 2.3 1.1-1.4 2.8-2.3 4.6-2.3 2.7 0 4.9 2.1 4.9 4.9 0 3.5-3.1 6.3-8.3 11l-1.2 1.1z" />
    </svg>
  );
}