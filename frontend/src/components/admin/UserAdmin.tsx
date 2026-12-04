'use client'
import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '@/lib/auth/context'
import { adminApi, type RoleAudit, type UserSort } from '@/lib/api/admin'
import type { Role, User } from '@/types'
import { Avatar } from '@/components/ui/Avatar'
import { Badge, type BadgeVariant } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { ROLE_LABELS } from '@/lib/constants'
import { AdminPagination, AdminTable, formatDate } from './AdminList'
import styles from './AdminList.module.css'

const ROLES: Role[] = ['student', 'teacher', 'moderator', 'admin']
const ROLE_BADGE: Record<Role, BadgeVariant> = {
  student: 'default',
  teacher: 'faculty',
  moderator: 'warning',
  admin: 'primary',
}
const ROLE_HINT: Record<Role, string> = {
  student: 'Xem, đăng bài và bình luận trong các phòng thảo luận.',
  teacher:
    'Như sinh viên, thêm quyền đánh dấu bình luận hữu ích với vai trò giảng viên.',
  moderator: 'Xử lý báo cáo và kiểm duyệt nội dung.',
  admin:
    'Toàn quyền quản trị: phòng thảo luận, danh mục học thuật và phân quyền.',
}

type ListState = { key: string; users?: User[]; total?: number; error?: string }

export function UserAdmin() {
  const { user: actor, isLoading } = useAuth()
  const [input, setInput] = useState(''),
    [query, setQuery] = useState(''),
    [roleFilter, setRoleFilter] = useState<Role | ''>(''),
    [sort, setSort] = useState<UserSort>('newest'),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(10),
    [revision, setRevision] = useState(0)
  const [result, setResult] = useState<ListState>()
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [modalError, setModalError] = useState('')

  const [editing, setEditing] = useState<User | null>(null),
    [target, setTarget] = useState<Role | ''>(''),
    [reason, setReason] = useState(''),
    [audits, setAudits] = useState<RoleAudit[] | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(input.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [input])

  const key = JSON.stringify([
    actor?.id,
    query,
    roleFilter,
    sort,
    page,
    pageSize,
    revision,
  ])
  const current = result?.key === key ? result : undefined

  useEffect(() => {
    if (actor?.role !== 'admin') return
    const controller = new AbortController()
    adminApi
      .users(
        { page, limit: pageSize, search: query, role: roleFilter, sort },
        controller.signal
      )
      .then((response) => {
        if (controller.signal.aborted) return
        const pages = Math.max(1, response.meta.totalPages)
        if (page > pages) setPage(pages)
        else
          setResult({
            key,
            users: response.data,
            total: response.meta.totalItems,
          })
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            error:
              e instanceof Error
                ? e.message
                : 'Không tải được danh sách người dùng.',
          })
      })
    return () => controller.abort()
  }, [actor?.role, key, page, pageSize, query, roleFilter, sort])

  // Chỉ để hiển thị; quyền admin được kiểm tra lại ở gateway và identity-service.
  if (isLoading) return <p>Đang kiểm tra quyền…</p>
  if (actor?.role !== 'admin') return <p>Bạn không có quyền truy cập.</p>

  function openRole(user: User) {
    setEditing(user)
    setTarget('')
    setReason('')
    setAudits(null)
    setModalError('')
    setNotice('')
    adminApi.audits(user.id).then(setAudits, () => setAudits([]))
  }

  async function changeRole(e: FormEvent) {
    e.preventDefault()
    if (!editing || !target) return
    if (reason.trim().length < 5) {
      setModalError('Vui lòng nhập lý do ít nhất 5 ký tự.')
      return
    }
    setBusy(true)
    setModalError('')
    try {
      await adminApi.changeRole(editing.id, target, reason.trim())
      setNotice(
        `Đã đổi quyền của ${editing.fullName}: ${ROLE_LABELS[editing.role]} → ${ROLE_LABELS[target]}.`
      )
      setEditing(null)
      setRevision((n) => n + 1)
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không đổi được quyền')
    } finally {
      setBusy(false)
    }
  }

  const users = current?.users ?? []

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Phân quyền người dùng</h1>
          <p className={styles.muted}>
            Tìm tài khoản và đổi vai trò; mọi thay đổi đều được ghi lý do vào
            nhật ký quản trị.
          </p>
        </div>
      </header>

      {current?.error && (
        <p role="alert" className={styles.error}>
          {current.error}{' '}
          <button type="button" onClick={() => setRevision((n) => n + 1)}>
            Tải lại dữ liệu
          </button>
        </p>
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}

      <div className={styles.toolbar}>
        <label className={styles.search}>
          Tìm kiếm
          <input
            type="search"
            placeholder="Tên, tên đăng nhập hoặc email…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        <label>
          Vai trò
          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value as Role | '')
              setPage(1)
            }}
          >
            <option value="">Tất cả</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sắp xếp
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as UserSort)
              setPage(1)
            }}
          >
            <option value="newest">Mới đăng ký trước</option>
            <option value="oldest">Cũ nhất trước</option>
            <option value="name">Tên A → Z</option>
          </select>
        </label>
        <div className={styles.toolbarAction}>
          <Button
            variant="ghost"
            disabled={!current || busy}
            onClick={() => setRevision((n) => n + 1)}
          >
            Tải lại
          </Button>
        </div>
      </div>

      <AdminTable
        columns={6}
        loading={!current}
        empty={
          current?.error
            ? 'Không tải được danh sách.'
            : 'Không tìm thấy tài khoản phù hợp.'
        }
        head={
          <tr>
            <th scope="col">Người dùng</th>
            <th scope="col">Vai trò</th>
            <th scope="col">Email</th>
            <th scope="col">Đăng nhập gần nhất</th>
            <th scope="col">Ngày tham gia</th>
            <th scope="col" className={styles.actionsCol}>
              Thao tác
            </th>
          </tr>
        }
      >
        {users.map((user) => (
          <tr key={user.id}>
            <td data-label="Người dùng">
              <div className={styles.userCell}>
                <Avatar src={user.avatarUrl} alt={user.fullName} size="sm" />
                <span>
                  <strong className={styles.roomName}>
                    {user.fullName}
                    {user.id === actor.id && (
                      <span className={styles.muted}> (bạn)</span>
                    )}
                  </strong>
                  <span className={styles.desc}>
                    {user.username ? `@${user.username}` : user.email}
                  </span>
                </span>
              </div>
            </td>
            <td data-label="Vai trò">
              <Badge variant={ROLE_BADGE[user.role]}>
                {ROLE_LABELS[user.role]}
              </Badge>
            </td>
            <td data-label="Email">
              <div className={styles.emailCell}>
                <span className={styles.email}>{user.email}</span>
                {user.isVerified ? (
                  <Badge variant="verified">Đã xác minh</Badge>
                ) : (
                  <Badge variant="muted">Chưa xác minh</Badge>
                )}
              </div>
            </td>

            <td data-label="Đăng nhập gần nhất">
              {user.lastLoginAt ? (
                formatDate(user.lastLoginAt)
              ) : (
                <span className={styles.zero}>Chưa đăng nhập</span>
              )}
            </td>
            <td data-label="Ngày tham gia">{formatDate(user.createdAt)}</td>
            <td data-label="Thao tác">
              <div className={styles.rowActions}>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => openRole(user)}
                >
                  {user.id === actor.id ? 'Xem' : 'Đổi quyền'}
                </Button>
              </div>
            </td>
          </tr>
        ))}
      </AdminTable>

      <AdminPagination
        total={current?.total ?? 0}
        page={page}
        pageSize={pageSize}
        unit="tài khoản"
        onPage={setPage}
        onPageSize={(n) => {
          setPageSize(n)
          setPage(1)
        }}
      />

      {/* Popup xem / đổi quyền */}
      <Modal
        open={!!editing}
        busy={busy}
        title="Phân quyền người dùng"
        onClose={() => setEditing(null)}
      >
        {editing && (
          <form className={styles.form} onSubmit={changeRole}>
            <dl className={styles.details}>
              <dt>Người dùng</dt>
              <dd>
                <strong>{editing.fullName}</strong>
                {editing.username && (
                  <span className={styles.muted}> @{editing.username}</span>
                )}
              </dd>
              <dt>Email</dt>
              <dd>{editing.email}</dd>
              <dt>Vai trò hiện tại</dt>
              <dd>
                <Badge variant={ROLE_BADGE[editing.role]}>
                  {ROLE_LABELS[editing.role]}
                </Badge>{' '}
                <span className={styles.muted}>{ROLE_HINT[editing.role]}</span>
              </dd>
              <dt>Ngày tham gia</dt>
              <dd>{formatDate(editing.createdAt)}</dd>
            </dl>

            {editing.id === actor.id ? (
              <p className={styles.notice}>
                Bạn không thể tự đổi quyền của chính mình.
              </p>
            ) : (
              <>
                {modalError && (
                  <p role="alert" className={styles.error}>
                    {modalError}
                  </p>
                )}
                <fieldset className={styles.choices} disabled={busy}>
                  <legend>Chuyển sang</legend>
                  {ROLES.filter((r) => r !== editing.role).map((r) => (
                    <label
                      key={r}
                      className={`${styles.choice} ${target === r ? styles.choiceActive : ''}`}
                    >
                      <input
                        type="radio"
                        name="target-role"
                        value={r}
                        checked={target === r}
                        onChange={() => setTarget(r)}
                      />
                      <span>
                        <strong>{ROLE_LABELS[r]}</strong>
                        <span className={styles.muted}>{ROLE_HINT[r]}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <label>
                  Lý do
                  <textarea
                    required
                    minLength={5}
                    maxLength={500}
                    value={reason}
                    disabled={busy}
                    placeholder="Ví dụ: được phân công làm kiểm duyệt viên của khoa"
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                {target === 'admin' && (
                  <p className={styles.hint}>
                    Quản trị viên có toàn quyền trên hệ thống, kể cả phân quyền
                    cho người khác.
                  </p>
                )}
              </>
            )}

            <div>
              <strong className={styles.sectionTitle}>Lịch sử đổi quyền</strong>
              {audits === null ? (
                <p className={styles.muted}>Đang tải…</p>
              ) : !audits.length ? (
                <p className={styles.muted}>Chưa có thay đổi nào.</p>
              ) : (
                <ul className={styles.history}>
                  {audits.map((a) => (
                    <li key={a.id}>
                      <span className={styles.muted}>
                        {formatDate(a.createdAt)}
                      </span>{' '}
                      {ROLE_LABELS[a.oldRole]} →{' '}
                      <strong>{ROLE_LABELS[a.newRole]}</strong>
                      <span className={styles.desc}>{a.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className={styles.modalActions}>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => setEditing(null)}
              >
                Đóng
              </Button>
              {editing.id !== actor.id && (
                <Button type="submit" disabled={busy || !target}>
                  {busy ? 'Đang cập nhật…' : 'Đổi quyền'}
                </Button>
              )}
            </div>
          </form>
        )}
      </Modal>
    </section>
  )
}
