// Pháo giấy nhỏ khi khách gửi bill xong. Dùng Web Animations API, tự dọn sau ~2 giây, máy bật "giảm chuyển động" thì bỏ qua.
export function confetti(count = 46) {
  try {
    if (typeof document === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#38bdf8', '#818cf8', '#f472b6', '#facc15', '#4ade80', '#fb923c'];
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:0;z-index:400;pointer-events:none;overflow:visible';
    document.body.appendChild(box);
    const w = window.innerWidth;
    for (let i = 0; i < count; i++) {
      const p = document.createElement('i');
      const size = 6 + Math.random() * 7;
      p.style.cssText = `position:absolute;left:${w / 2}px;top:${window.innerHeight * 0.35}px;width:${size}px;height:${size * 0.55}px;background:${colors[i % colors.length]};border-radius:2px`;
      box.appendChild(p);
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
      const dist = 120 + Math.random() * 260;
      const dx = Math.cos(ang) * dist;
      const dy = Math.sin(ang) * dist;
      p.animate(
        [
          { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
          { transform: `translate(${dx}px,${dy}px) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: 0.45 },
          { transform: `translate(${dx * 1.15}px,${dy + 380 + Math.random() * 160}px) rotate(${Math.random() * 720}deg)`, opacity: 0 },
        ],
        { duration: 1400 + Math.random() * 600, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' },
      );
    }
    setTimeout(() => box.remove(), 2200);
  } catch { /* hiệu ứng lỗi thì bỏ qua */ }
}
