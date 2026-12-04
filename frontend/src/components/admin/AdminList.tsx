'use client'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { roomsApi } from '@/lib/api/rooms'
import type { Room } from '@/types'
import styles from './AdminList.module.css'

/** Các thành phần dùng chung cho danh sách quản trị: bảng, thẻ thống kê, bộ lọc, phân trang. */

const dateFmt = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
export const formatDate = (value?: string) =>
  value ? dateFmt.format(new Date(value)) : '—'

const PAGE_SIZES = [10, 20, 50]

/** Danh sách phòng để đếm phòng gắn với ngành / môn; null khi chưa tải được (hiện "—" thay vì 0). */
export function useRoomList() {
  const [rooms, setRooms] = useState<Room[] | null>(null)
  useEffect(() => {
    let active = true
    roomsApi.list().then(
      (items) => active && setRooms(items),
      () => undefined
    )
    return () => {
      active = false
    }
  }, [])
  return rooms
}

export function CountCell({
  label,
  value,
  zero,
}: {
  label: string
  value: number | null
  zero?: string
}) {
  return (
    <td data-label={label} className={styles.num}>
      {value === null ? (
        '—'
      ) : value === 0 ? (
        <span className={styles.zero}>{zero ?? 0}</span>
      ) : (
        value
      )}
    </td>
  )
}

export function AdminPagination({
  total,
  page,
  pageSize,
  unit,
  onPage,
  onPageSize,
}: {
  total: number
  page: number
  pageSize: number
  unit: string
  onPage: (page: number) => void
  onPageSize: (size: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <nav className={styles.pagination} aria-label="Phân trang">
      <span className={styles.muted}>
        {total
          ? `Hiển thị ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} / ${total} ${unit}`
          : `0 ${unit}`}
      </span>
      <div className={styles.pager}>
        <Button
          size="sm"
          variant="ghost"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          ‹ Trước
        </Button>
        {Array.from({ length: pages }, (_, i) => i + 1)
          .filter((p) => p === 1 || p === pages || Math.abs(p - page) <= 1)
          .map((p, i, arr) => (
            <span key={p} className={styles.pageGroup}>
              {i > 0 && p - arr[i - 1] > 1 && (
                <span className={styles.muted}>…</span>
              )}
              <button
                type="button"
                className={`${styles.pageBtn} ${p === page ? styles.pageBtnActive : ''}`}
                aria-current={p === page ? 'page' : undefined}
                onClick={() => onPage(p)}
              >
                {p}
              </button>
            </span>
          ))}
        <Button
          size="sm"
          variant="ghost"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          Sau ›
        </Button>
      </div>
      <label className={styles.pageSize}>
        Mỗi trang
        <select
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
        >
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    </nav>
  )
}

// Danh mục học thuật (ngành, môn, chủ đề) có cùng dạng: mã, tên, mô tả, trạng thái.

export type CatalogStatus = 'active' | 'inactive'
export const CATALOG_STATUS_LABELS: Record<CatalogStatus, string> = {
  active: 'Hoạt động',
  inactive: 'Không hoạt động',
}
const CATALOG_TONE: Record<CatalogStatus, string> = {
  active: 'stat_active',
  inactive: 'stat_archived',
}

export function CatalogStatusBadge({ status }: { status: CatalogStatus }) {
  return (
    <Badge variant={status === 'active' ? 'verified' : 'default'}>
      {CATALOG_STATUS_LABELS[status]}
    </Badge>
  )
}

interface CatalogRow {
  code: string | null
  name: string
  description: string
  status: CatalogStatus
  createdAt?: string
}
type CatalogSort = 'newest' | 'oldest' | 'code' | 'name'

/** Tìm kiếm, lọc trạng thái, sắp xếp và phân trang phía client cho một danh mục. */
export function useCatalogList<T extends CatalogRow>(items: T[]) {
  const [query, setQuery] = useState(''),
    [status, setStatus] = useState<CatalogStatus | ''>(''),
    [sort, setSort] = useState<CatalogSort>('newest'),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(10)
  const counts = useMemo(() => {
    const c: Record<CatalogStatus, number> = { active: 0, inactive: 0 }
    for (const item of items) c[item.status] += 1
    return c
  }, [items])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const time = (r: T) => (r.createdAt ? Date.parse(r.createdAt) : 0)
    return items
      .filter(
        (r) =>
          (!status || r.status === status) &&
          (!q ||
            r.name.toLowerCase().includes(q) ||
            r.code?.toLowerCase().includes(q) ||
            r.description?.toLowerCase().includes(q))
      )
      .sort((a, b) =>
        sort === 'name'
          ? a.name.localeCompare(b.name, 'vi')
          : sort === 'code'
            ? (a.code ?? '').localeCompare(b.code ?? '', 'vi')
            : sort === 'newest'
              ? time(b) - time(a)
              : time(a) - time(b)
      )
  }, [items, query, status, sort])
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages)
  /** Đưa danh sách về trạng thái mặc định để thấy ngay mục vừa tạo. */
  const showNewest = () => {
    setQuery('')
    setStatus('')
    setSort('newest')
    setPage(1)
  }
  return {
    filtered,
    visible: filtered.slice((current - 1) * pageSize, current * pageSize),
    counts,
    showNewest,
    toolbar: (extra?: ReactNode) => (
      <>
        <div className={styles.toolbar}>
          <label className={styles.search}>
            Tìm kiếm
            <input
              type="search"
              placeholder="Mã, tên hoặc mô tả…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
            />
          </label>
          {extra}
          <label>
            Trạng thái
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as CatalogStatus | '')
                setPage(1)
              }}
            >
              <option value="">Tất cả</option>
              <option value="active">Hoạt động</option>
              <option value="inactive">Không hoạt động</option>
            </select>
          </label>
          <label>
            Sắp xếp
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as CatalogSort)}
            >
              <option value="newest">Mới tạo trước</option>
              <option value="oldest">Cũ nhất trước</option>
              <option value="code">Mã A → Z</option>
              <option value="name">Tên A → Z</option>
            </select>
          </label>
        </div>
      </>
    ),
    pagination: (unit: string) => (
      <AdminPagination
        total={filtered.length}
        page={current}
        pageSize={pageSize}
        unit={unit}
        onPage={setPage}
        onPageSize={(n) => {
          setPageSize(n)
          setPage(1)
        }}
      />
    ),
  }
}

/** Bảng với dòng "đang tải" / "trống" chuẩn. */
export function AdminTable({
  head,
  columns,
  loading,
  empty,
  children,
}: {
  head: ReactNode
  columns: number
  loading: boolean
  empty: string
  children: ReactNode[]
}) {
  const cols = columns
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>{head}</thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={cols} className={styles.empty}>
                Đang tải…
              </td>
            </tr>
          ) : !children.length ? (
            <tr>
              <td colSpan={cols} className={styles.empty}>
                {empty}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  )
}
