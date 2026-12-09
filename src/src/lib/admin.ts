import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * Xác thực request từ trình duyệt: cần header "Authorization: Bearer <access_token>".
 * Client trả về mang theo token của người dùng nên RLS nhận đúng danh tính (auth.uid()).
 */
export async function requireAdmin(request: Request) {
  if (!url || !anonKey) {
    return { ok: false as const, status: 500, message: 'Thiếu cấu hình Supabase trong .env.local.' };
  }
  const header = request.headers.get('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return { ok: false as const, status: 401, message: 'Bạn cần đăng nhập.' };

  const supabase = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error } = await supabase.auth.getUser(token);
  if (error || !userData.user) return { ok: false as const, status: 401, message: 'Phiên đăng nhập không hợp lệ.' };

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', userData.user.id).maybeSingle();
  if (profile?.role !== 'admin') return { ok: false as const, status: 403, message: 'Tài khoản không có quyền quản trị.' };

  return { ok: true as const, supabase, user: userData.user };
}
