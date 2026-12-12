import { getSupabase } from '@/lib/supabase';

// Dùng ở trang quản trị: tải ảnh lên / xóa ảnh qua API của shop (ảnh nằm trên Cloudflare R2)

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Phiên đăng nhập đã hết, hãy đăng nhập lại.');
  return { Authorization: `Bearer ${token}` };
}

export async function uploadImage(file: File): Promise<string> {
  const body = new FormData();
  body.append('file', file);
  const res = await fetch('/api/images', { method: 'POST', headers: await authHeader(), body });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.url) throw new Error(json?.error || 'Không tải được ảnh lên.');
  return json.url as string;
}

// Ảnh trên R2 xóa qua API. Ảnh cũ chưa chuyển khỏi Supabase thì vẫn xóa như trước.
export async function deleteImage(url: string | null): Promise<void> {
  if (!url) return;
  try {
    const marker = '/product-images/';
    const i = url.indexOf(marker);
    if (i >= 0 && url.includes('/storage/v1/')) {
      const path = decodeURIComponent(url.slice(i + marker.length).split('?')[0]);
      await getSupabase().storage.from('product-images').remove([path]);
      return;
    }
    await fetch('/api/images', {
      method: 'DELETE',
      headers: { ...(await authHeader()), 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
  } catch {
    /* xóa ảnh thất bại không làm hỏng thao tác chính */
  }
}
