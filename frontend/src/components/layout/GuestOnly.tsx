'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth/context';
import { ROUTES } from '@/lib/constants';

/** Trang đích sau đăng nhập: chỉ nhận đường dẫn nội bộ trong `?next=`. */
function destination() {
  const requested = new URLSearchParams(window.location.search).get('next');
  const url = requested?.startsWith('/') ? URL.parse(requested, window.location.origin) : null;
  return url?.origin === window.location.origin && !url.pathname.startsWith('//')
    ? url.pathname + url.search + url.hash
    : ROUTES.HOME;
}

/**
 * Trang dành cho khách (đăng nhập, đăng ký…). Khi đã có phiên đăng nhập — kể cả khi quay lại
 * bằng nút Back của trình duyệt — thay mục lịch sử hiện tại bằng trang đích thay vì hiện lại form.
 */
export function GuestOnly({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (isAuthenticated) router.replace(destination());
  }, [isAuthenticated, router]);

  if (isLoading || isAuthenticated) return null;
  return children;
}
