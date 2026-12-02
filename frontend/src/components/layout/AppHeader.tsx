'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '@/lib/auth/context'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { NotificationBell } from '@/components/notifications/NotificationBell'
import { ROUTES, SITE_NAME } from '@/lib/constants'
import { SidebarNav } from './SidebarNav'
import styles from './AppHeader.module.css'

function HeaderSearch({ mobile = false, onSearch }: { mobile?: boolean; onSearch: (query: string) => void }) {
  const id = mobile ? 'mobile-search' : 'global-search'

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = String(new FormData(event.currentTarget).get('search') ?? '').trim()
    if (query) onSearch(query)
  }

  return (
    <form className={mobile ? styles.mobileSearch : styles.searchWrap} onSubmit={submit} role="search">
      <label htmlFor={id} className="sr-only">Tìm bài viết</label>
      <div className={styles.searchBox}>
        <span className={styles.searchIcon} aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
            <path
              d="M6.5 1a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM0 6.5a6.5 6.5 0 1112.07 3.364l2.533 2.534a.5.5 0 11-.707.707L11.363 9.57A6.5 6.5 0 010 6.5z"
              fill="currentColor"
              fillRule="evenodd"
              clipRule="evenodd"
            />
          </svg>
        </span>
        <input id={id} name="search" type="search" enterKeyHint="search" className={styles.searchInput} placeholder="Tìm bài viết theo tiêu đề…" />
        {mobile && <Button type="submit" size="sm">Tìm</Button>}
      </div>
    </form>
  )
}

export function AppHeader() {
  const { user, isAuthenticated, logout } = useAuth()
  const router = useRouter()
  const menu = useRef<HTMLDialogElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 640px)')
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (!event.matches) menu.current?.close()
    }
    mobile.addEventListener('change', closeOnDesktop)
    return () => mobile.removeEventListener('change', closeOnDesktop)
  }, [])

  function closeMenu() {
    menu.current?.close()
  }

  function search(query: string) {
    closeMenu()
    router.push(`/?search=${encodeURIComponent(query)}`)
  }

  async function handleLogout() {
    await logout()
    router.push(ROUTES.LOGIN)
  }

  return (
    <header className={styles.header} role="banner">
      <div className={styles.inner}>
<<<<<<< HEAD
        {/* Logo */}
        <Link
          href={ROUTES.HOME}
          className={styles.logo}
          aria-label={`${SITE_NAME} home`}
        >
          <span className={styles.logoMark} aria-hidden="true">
            AS
          </span>
          <span className={styles.logoText}>{SITE_NAME}</span>
        </Link>

        {/* Search — center */}
        <div className={styles.searchWrap}>
          <label htmlFor="global-search" className="sr-only">
            Tìm bài đăng
          </label>
          <div className={styles.searchBox}>
            <span className={styles.searchIcon} aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
                <path
                  d="M6.5 1a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM0 6.5a6.5 6.5 0 1112.07 3.364l2.533 2.534a.5.5 0 11-.707.707L11.363 9.57A6.5 6.5 0 010 6.5z"
                  fill="currentColor"
                  fillRule="evenodd"
                  clipRule="evenodd"
                />
              </svg>
            </span>
            <input
              id="global-search"
              type="search"
              className={styles.searchInput}
              placeholder="Tìm bài đăng theo tiêu đề…"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                  router.push(
                    `/?search=${encodeURIComponent(e.currentTarget.value.trim())}`
                  )
                }
              }}
            />
            <kbd className={styles.searchKbd} aria-hidden="true">
              /
            </kbd>
          </div>
=======
        <div className={styles.brand}>
          <button
            type="button"
            className={styles.menuButton}
            aria-label="Mở menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => {
              menu.current?.showModal()
              setMenuOpen(true)
            }}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M3 4.5h12M3 9h12M3 13.5h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          <Link href={ROUTES.HOME} className={styles.logo} aria-label="Trang chủ AcaSocial">
            <span className={styles.logoMark} aria-hidden="true">AS</span>
            <span className={styles.logoText}>{SITE_NAME}</span>
          </Link>
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
        </div>
        <HeaderSearch onSearch={search} />

        {/* Right actions */}
        <div className={styles.actions}>
          {isAuthenticated && user ? (
            <>
              <NotificationBell />

              <Link
                href={ROUTES.PROFILE}
                className={styles.avatarLink}
                aria-label="Hồ sơ của bạn"
              >
                <Avatar src={user.avatarUrl} alt={user.fullName} size="sm" />
              </Link>
              <button
                className={styles.logoutBtn}
                onClick={handleLogout}
                aria-label="Đăng xuất"
                title="Đăng xuất"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M6 3H3a1 1 0 00-1 1v8a1 1 0 001 1h3M10 11l3-3-3-3M13 8H6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                size="sm"
                className={styles.ghostWhite}
                onClick={() => router.push(ROUTES.LOGIN)}
              >
                Đăng nhập
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => router.push(ROUTES.REGISTER)}
              >
                Đăng ký
              </Button>
            </>
          )}
        </div>
      </div>
      <dialog id="mobile-menu" ref={menu} className={styles.menuDialog} aria-labelledby="mobile-menu-title" onClose={() => setMenuOpen(false)}>
        <div className={styles.menuHeading}>
          <h2 id="mobile-menu-title">Điều hướng</h2>
          <Button type="button" size="sm" variant="ghost" onClick={closeMenu}>Đóng</Button>
        </div>
        <HeaderSearch mobile onSearch={search} />
        {menuOpen && <SidebarNav onNavigate={closeMenu} />}
      </dialog>
    </header>
  )
}
