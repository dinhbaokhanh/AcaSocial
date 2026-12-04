'use client'
import { useState } from 'react'
import { useAuth } from '@/lib/auth/context'
import { CourseAdmin } from '@/components/admin/CourseAdmin'
import { MajorAdmin } from '@/components/admin/MajorAdmin'
import { TopicAdmin } from '@/components/admin/TopicAdmin'
import styles from '@/components/admin/AdminList.module.css'
import Link from 'next/link'

const tabs = [
  ['courses', 'Môn học'],
  ['majors', 'Ngành học'],
  ['topics', 'Chủ đề'],
] as const

export default function Page() {
  const { user, isLoading } = useAuth()
  const [tab, setTab] = useState<(typeof tabs)[number][0]>('courses')
  if (isLoading) return <p>Đang kiểm tra quyền…</p>
  if (user?.role !== 'admin') return <p>Bạn không có quyền truy cập.</p>
  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Quản lý danh mục học thuật</h1>
          <p className={styles.muted}>
            Ngành học, môn học và chủ đề dùng để gắn ngữ cảnh cho phòng thảo
            luận.
          </p>
        </div>
      </header>
      <Link href="/admin/rooms" className={styles.link}>
        Quản lý phòng thảo luận →
      </Link>
      <nav className={styles.tabs} role="tablist" aria-label="Loại danh mục">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`${styles.tab} ${tab === key ? styles.tabActive : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === 'courses' && <CourseAdmin />}
      {tab === 'majors' && <MajorAdmin />}
      {tab === 'topics' && <TopicAdmin />}
    </section>
  )
}
