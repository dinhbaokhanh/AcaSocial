'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRouter } from 'next/navigation';
import { useRoom } from '@/lib/rooms/context';
import styles from './SidebarNav.module.css';
import { useAuth } from '@/lib/auth/context';

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  exact?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: '/',
    label: 'Bảng tin',
    exact: true,
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M2 7l7-5 7 5v9a1 1 0 01-1 1H3a1 1 0 01-1-1V7z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M6 16v-6h6v6" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: '/questions',
    label: 'Câu hỏi',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth="1.5" />
        <path d="M9 13v-1m0-2.5c0-1.5 2-1.5 2-3a2 2 0 00-4 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    href: '/discussions',
    label: 'Thảo luận',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M2 3h14a1 1 0 011 1v8a1 1 0 01-1 1H5l-3 2V4a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: '/tags',
    label: 'Thẻ chủ đề',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M2 2h7l7 7-7 7-7-7V2z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="6" cy="6" r="1" fill="currentColor" />
      </svg>
    ),
  },
];

const ADMIN_LINKS = [
  { href: '/admin/rooms', label: 'Quản lý phòng thảo luận' },
  { href: '/admin/courses', label: 'Quản lý danh mục học thuật' },
  { href: '/admin/users', label: 'Phân quyền người dùng' },
] as const;

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { rooms, selectedRoom, selectRoom } = useRoom();
  const { user } = useAuth();
  const onFeed = pathname === '/';
  const showAdminSection = !!user && (['admin', 'moderator'].includes(user.role) || rooms.some(room => room.canManage));

  function isActive(item: NavItem): boolean {
    if (item.exact) return pathname === item.href;
    return pathname.startsWith(item.href);
  }

  function sectionLink(href: string) {
    const currentPage = pathname === href;
    const withinSection = pathname.startsWith(`${href}/`);
    return {
      className: currentPage || withinSection ? `${styles.link} ${styles.active}` : styles.link,
      'aria-current': currentPage ? 'page' as const : withinSection ? 'location' as const : undefined,
    };
  }

  return (
    <nav className={styles.nav} aria-label="Điều hướng chính">
      <ul role="list" className={styles.list}>
        {NAV_ITEMS.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              onNavigate={onNavigate}
              className={[styles.link, isActive(item) ? styles.active : '']
                .filter(Boolean)
                .join(' ')}
              aria-current={isActive(item) ? 'page' : undefined}
            >
              <span className={styles.icon}>{item.icon}</span>
              <span className={styles.label}>{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className={styles.divider} />
      {user && <Link className={styles.link} href="/reputation">Điểm uy tín và huy hiệu</Link>}
      {user?.role === 'admin' && <Link className={styles.link} href="/admin/gamification">Cấu hình Gamification</Link>}

<<<<<<< HEAD
      {user && (['admin', 'moderator'].includes(user.role) || rooms.some(room => room.canManage)) && (
        <div className={styles.section}>
          <p className={styles.sectionLabel}>Quản trị</p>
          <ul role="list" className={styles.list}>
            <li><Link className={[styles.link, pathname.startsWith('/moderation') ? styles.active : ''].filter(Boolean).join(' ')} href="/moderation"><span className={styles.label}>Duyệt bài đăng</span></Link></li>
            {user.role === 'admin' && <><li><Link className={styles.link} href="/admin/rooms"><span className={styles.label}>Quản lý room</span></Link></li><li><Link className={styles.link} href="/admin/courses"><span className={styles.label}>Quản lý môn học</span></Link></li></>}
            {user?.role === 'admin' && <li><Link className={[styles.link, pathname.startsWith('/admin/users') ? styles.active : ''].filter(Boolean).join(' ')} href="/admin/users"><span className={styles.label}>Phân quyền</span></Link></li>}
          </ul>
        </div>
=======
      {showAdminSection && (
        <>
          <div className={styles.section}>
            <p className={styles.sectionLabel}>Quản trị</p>
            <ul role="list" className={styles.list}>
              <li>
                <Link href="/moderation" onNavigate={onNavigate} {...sectionLink('/moderation')}>
                  <span className={styles.label}>Duyệt bài viết</span>
                </Link>
              </li>
              {user?.role === 'admin' && ADMIN_LINKS.map(({ href, label }) => (
                <li key={href}>
                  <Link href={href} onNavigate={onNavigate} {...sectionLink(href)}>
                    <span className={styles.label}>{label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className={styles.divider} />
        </>
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
      )}

      <div className={styles.section}>
        <p className={styles.sectionLabel}>Phòng thảo luận</p>
<<<<<<< HEAD
        <Link className={styles.link} href="/rooms">Tra cứu và room lưu trữ</Link>
=======
        <Link href="/rooms" onNavigate={onNavigate} {...sectionLink('/rooms')}>
          Danh sách phòng thảo luận
        </Link>
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
        <ul role="list" className={styles.list}>
          {rooms.filter((room) => room.status === 'active').slice(0, 8).map((room) => (
            <li key={room.id}>
              <button
                type="button"
                className={[
                  styles.link,
                  styles.roomButton,
                  onFeed && selectedRoom?.id === room.id && styles.roomSelected,
                ].filter(Boolean).join(' ')}
                aria-pressed={onFeed ? selectedRoom?.id === room.id : undefined}
                onClick={() => {
                  selectRoom(room);
                  onNavigate?.();
                  router.push('/');
                }}
              >
                <span className={styles.roomGlyph} aria-hidden="true">
                  {room.roomType === 'course' ? (
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <path d="M2 2h8a1 1 0 011 1v7a1 1 0 01-1 1H2a1 1 0 01-1-1V3a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.3"/>
                      <path d="M1 5h10" stroke="currentColor" strokeWidth="1.3"/>
                    </svg>
                  ) : room.roomType === 'major' ? (
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <rect x="2" y="1" width="8" height="10" rx="1" stroke="currentColor" strokeWidth="1.3"/>
                      <path d="M4 4h4M4 6.5h4M4 9h2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                    </svg>
                  ) : room.roomType === 'event' ? (
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <rect x="1" y="2" width="10" height="9" rx="1" stroke="currentColor" strokeWidth="1.3"/>
                      <path d="M1 5h10M4 1v2M8 1v2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                    </svg>
                  ) : (
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <path d="M1 2h10a.5.5 0 01.5.5v6a.5.5 0 01-.5.5H3.5L1 11V2.5A.5.5 0 011 2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
                    </svg>
                  )}
                </span>
                <span className={styles.label}>{room.name}</span>
              </button>
            </li>
          ))}
          {rooms.length === 0 && <li className={styles.noRooms}>Chưa có phòng thảo luận</li>}
        </ul>
      </div>

      <div className={styles.divider} />

      <div className={styles.section}>
        <p className={styles.sectionLabel}>Tài khoản</p>
        <ul role="list" className={styles.list}>
          <li>
            <Link
              href="/profile"
              onNavigate={onNavigate}
              className={[styles.link, pathname.startsWith('/profile') ? styles.active : '']
                .filter(Boolean)
                .join(' ')}
              aria-current={pathname.startsWith('/profile') ? 'page' : undefined}
            >
              <span className={styles.icon}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <circle cx="9" cy="6" r="3" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M2 16c0-3.314 3.134-6 7-6s7 2.686 7 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </span>
              <span className={styles.label}>Hồ sơ</span>
            </Link>
          </li>
        </ul>
      </div>
    </nav>
  );
}
