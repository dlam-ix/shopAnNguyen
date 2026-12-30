// Nhận biết khách đang mở web trong trình duyệt nhúng của Messenger / Facebook / Zalo / Instagram...
// (các trình duyệt này hay lỗi khi chọn ảnh hoặc mở tab mới)
export function detectInApp(): string | null {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent || '';
  if (/FBAN|FBAV|FB_IAB|FBIOS|Messenger/i.test(ua)) return 'Messenger / Facebook';
  if (/Zalo/i.test(ua)) return 'Zalo';
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return 'TikTok';
  return null;
}

// Android: link mở thẳng bằng Chrome. iPhone không ép được nên chỉ hướng dẫn.
export function chromeIntent(href: string): string | null {
  if (typeof navigator === 'undefined' || !/Android/i.test(navigator.userAgent)) return null;
  try {
    const u = new URL(href);
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(':', '')};package=com.android.chrome;end`;
  } catch { return null; }
}
