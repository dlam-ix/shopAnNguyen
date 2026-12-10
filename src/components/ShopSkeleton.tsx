import '@/app/shop.css';

// Khung xám hiện ra trong lúc server đang lấy sản phẩm từ Supabase
export default function ShopSkeleton() {
  return (
    <div className="gh" aria-busy="true" aria-label="Đang tải sản phẩm">
      <header className="gh-top">
        <div className="gh-stripe" />
        <div className="gh-top-inner">
          <div className="gh-skel gh-skel-logo" />
          <div className="gh-skel gh-skel-search" />
          <div className="gh-skel gh-skel-right" />
        </div>
      </header>
      <main className="gh-main">
        <div className="gh-content">
        <section className="gh-grid">
          {Array.from({ length: 14 }, (_, i) => (
            <div className="gh-card gh-skel-card" key={i}>
              <div className="gh-skel gh-skel-img" />
              <div className="gh-skel gh-skel-line" />
              <div className="gh-skel gh-skel-line short" />
              <div className="gh-skel gh-skel-btn" />
            </div>
          ))}
        </section>
        </div>
      </main>
    </div>
  );
}
