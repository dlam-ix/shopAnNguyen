'use client';
import { useEffect, useState } from 'react';
import { getSupabase } from './supabase';

export type ProfileState = {
  loading: boolean;
  email: string | null;
  name: string | null;
  role: 'customer' | 'admin' | null;
  error: string | null;
};

/** Trạng thái đăng nhập hiện tại + role lấy từ bảng profiles. */
export function useProfile(): ProfileState {
  const [state, setState] = useState<ProfileState>({ loading: true, email: null, name: null, role: null, error: null });

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    async function load() {
      try {
        const s = getSupabase();
        const { data: { session } } = await s.auth.getSession();
        if (!session) {
          if (active) setState({ loading: false, email: null, name: null, role: null, error: null });
          return;
        }
        const { data, error } = await s.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
        if (error) console.error('PROFILE ERROR:', error);
        if (active) {
          setState({
            loading: false,
            email: session.user.email ?? null,
            name: ((session.user.user_metadata?.full_name || session.user.user_metadata?.name || '') as string).trim() || null,
            role: (data?.role as 'customer' | 'admin' | undefined) ?? null,
            error: error?.message ?? null,
          });
        }
      } catch (e: any) {
        console.error('AUTH ERROR:', e);
        if (active) setState({ loading: false, email: null, name: null, role: null, error: e?.message ?? 'Lỗi không xác định' });
      }
    }

    load();
    try {
      const { data } = getSupabase().auth.onAuthStateChange(() => {
        // Không gọi Supabase trực tiếp trong callback để tránh treo; đẩy sang tick sau.
        setTimeout(load, 0);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch {
      /* thiếu env: load() đã ghi lỗi */
    }

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  return state;
}