import { getSupabase } from '@/lib/supabase';

/** Báo cho web làm mới ngay danh sách sản phẩm/tag của khách (lỗi thì bỏ qua, tối đa 1 phút web cũng tự cập nhật). */
export async function revalidateShop() {
  try {
    const { data } = await getSupabase().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch('/api/revalidate', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  } catch {
    /* bỏ qua */
  }
}
