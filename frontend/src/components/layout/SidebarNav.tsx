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
    href: '/tags',
    label: 'Danh mục tag',
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M2 2h7l7 7-7 7-7-7V2z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="6" cy="6" r="1" fill="currentColor" />
      </svg>
    ),
  },
];

const REVIEW_ICON = (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <path d="M9 1.5l6 2.5v4.5c0 3.8-2.6 6.6-6 8-3.4-1.4-6-4.2-6-8V4l6-2.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M6 9l2 2 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const CASES_ICON = (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <path d="M3.5 16V2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M3.5 3h10l-2 3.5 2 3.5h-10" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

const ROOMS_ICON = (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <path d="M2 3.5A1.5 1.5 0 013.5 2h11A1.5 1.5 0 0116 3.5v7a1.5 1.5 0 01-1.5 1.5H7l-4 3.5V12h-.5A1.5 1.5 0 012 10.5v-7z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M5.5 6h7M5.5 8.5h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const CATALOG_ICON = (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <path d="M2 3.5c2.5-1 4.5-1 7 .5v11.5c-2.5-1.5-4.5-1.5-7-.5V3.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M16 3.5c-2.5-1-4.5-1-7 .5v11.5c2.5-1.5 4.5-1.5 7-.5V3.5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

const USERS_ICON = (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <circle cx="7" cy="6" r="2.75" stroke="currentColor" strokeWidth="1.5" />
    <path d="M1.75 15.5c.5-2.75 2.6-4.5 5.25-4.5s4.75 1.75 5.25 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M12 3.5a2.5 2.5 0 010 5M13.5 11.25c1.5.6 2.5 2 2.75 4.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const ROOM_LIST_ICON = (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <rect x="2" y="2" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
    <rect x="10.5" y="2" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
    <rect x="2" y="10.5" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
    <rect x="10.5" y="10.5" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

const ADMIN_LINKS = [
  { href: '/admin/rooms', label: 'Quản lý phòng thảo luận', icon: ROOMS_ICON },
  { href: '/admin/courses', label: 'Quản lý danh mục học thuật', icon: CATALOG_ICON },
  { href: '/admin/users', label: 'Phân quyền người dùng', icon: USERS_ICON },
] as const;

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { rooms, selectedRoom, selectRoom } = useRoom();
  const { user } = useAuth();
  const onFeed = pathname === '/';
  const canReviewCases = !!user && ['admin', 'moderator'].includes(user.role);
  const showAdminSection = canReviewCases || rooms.some(room => room.canManage);
  const onCases = pathname === '/moderation/cases' || pathname.startsWith('/moderation/cases/');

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

      {showAdminSection && (
        <>
          <div className={styles.section}>
            <p className={styles.sectionLabel}>Quản trị</p>
            <ul role="list" className={styles.list}>
              <li>
                <Link href="/moderation" onNavigate={onNavigate} {...(onCases ? { className: styles.link } : sectionLink('/moderation'))}>
                  <span className={styles.icon}>{REVIEW_ICON}</span>
                  <span className={styles.label}>Duyệt bài viết</span>
                </Link>
              </li>
              {canReviewCases && (
                <li>
                  <Link href="/moderation/cases" onNavigate={onNavigate} {...sectionLink('/moderation/cases')}>
                    <span className={styles.icon}>{CASES_ICON}</span>
                    <span className={styles.label}>Hồ sơ báo cáo</span>
                  </Link>
                </li>
              )}
              {user?.role === 'admin' && ADMIN_LINKS.map(({ href, label, icon }) => (
                <li key={href}>
                  <Link href={href} onNavigate={onNavigate} {...sectionLink(href)}>
                    <span className={styles.icon}>{icon}</span>
                    <span className={styles.label}>{label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className={styles.divider} />
        </>
      )}

      <div className={styles.section}>
        <p className={styles.sectionLabel}>Phòng thảo luận</p>
        <Link href="/rooms" onNavigate={onNavigate} {...sectionLink('/rooms')}>
          <span className={styles.icon}>{ROOM_LIST_ICON}</span>
          <span className={styles.label}>Danh sách phòng thảo luận</span>
        </Link>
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
