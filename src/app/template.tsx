import './motion.css';
import MotionFx from '@/components/MotionFx';

// Mỗi lần chuyển trang, nội dung hiện dần nhẹ nhàng (template được dựng lại ở mỗi lần đổi trang).
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-in">
      {children}
      <MotionFx />
    </div>
  );
}