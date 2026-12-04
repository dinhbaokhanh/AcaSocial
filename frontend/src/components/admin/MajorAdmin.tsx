'use client'
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react'
import {
  academicApi,
  type CatalogItem,
  type MajorItem,
} from '@/lib/api/academic'
import { useConfirm } from '@/lib/confirm/context'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import type { MajorCourse } from '@/types'
import {
  AdminTable,
  CatalogStatusBadge,
  CountCell,
  useCatalogList,
  useRoomList,
} from './AdminList'
import styles from './AdminList.module.css'

export function MajorAdmin() {
  const { confirm } = useConfirm()
  const [majors, setMajors] = useState<MajorItem[]>([]),
    [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<CatalogItem | null>(null),
    [showForm, setShowForm] = useState(false)
  const [code, setCode] = useState(''),
    [name, setName] = useState(''),
    [description, setDescription] = useState(''),
    [status, setStatus] = useState<'active' | 'inactive'>('active')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [modalError, setModalError] = useState(''),
    [notice, setNotice] = useState('')
  const [viewing, setViewing] = useState<CatalogItem | null>(null),
    [courses, setCourses] = useState<MajorCourse[]>([]),
    [coursesLoading, setCoursesLoading] = useState(false),
    [courseNotice, setCourseNotice] = useState('')
  const list = useCatalogList(majors)
  const rooms = useRoomList()
  // Gồm phòng ngành và phòng môn học thuộc ngành.
  const roomsByMajor = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of rooms ?? []) {
      const major = r.academicBinding?.majorId
      if (major) counts.set(major, (counts.get(major) ?? 0) + 1)
    }
    return counts
  }, [rooms])

  const load = useCallback(async () => {
    try {
      setMajors(await academicApi.majors())
      setError('')
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Không tải được danh sách ngành'
      )
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  function openForm(item: CatalogItem | null) {
    setEditing(item)
    setCode(item?.code ?? '')
    setName(item?.name ?? '')
    setDescription(item?.description ?? '')
    setStatus(item?.status ?? 'active')
    setModalError('')
    setNotice('')
    setShowForm(true)
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setModalError('')
    try {
      if (editing)
        await academicApi.updateMajor(editing.id, {
          name: name.trim(),
          description: description.trim(),
          status,
        })
      else {
        await academicApi.createMajor({
          code: code.trim().toUpperCase(),
          name: name.trim(),
          description: description.trim(),
        })
        list.showNewest()
      }
      setShowForm(false)
      setNotice(editing ? 'Đã cập nhật ngành.' : 'Đã thêm ngành mới.')
      await load()
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'Không lưu được ngành')
    } finally {
      setBusy(false)
    }
  }
  async function view(item: CatalogItem) {
    setViewing(item)
    setCourses([])
    setModalError('')
    setCourseNotice('')
    setCoursesLoading(true)
    try {
      setCourses(await academicApi.majorCourses(item.id))
    } catch (e) {
      setModalError(
        e instanceof Error ? e.message : 'Không tải được môn của ngành'
      )
    } finally {
      setCoursesLoading(false)
    }
  }
  async function unlink(row: MajorCourse) {
    if (!viewing) return
    if (
      !(await confirm({
        title: `Gỡ “${row.course.name}” khỏi ngành?`,
        message:
          'Môn học vẫn còn trong danh mục. Phòng thảo luận đang gắn với môn này trong ngành sẽ mất ngữ cảnh học thuật. Nếu đây là ngành cuối cùng của môn, môn sẽ chuyển sang trạng thái không hoạt động.',
        confirmLabel: 'Gỡ khỏi ngành',
        danger: true,
      }))
    )
      return
    setBusy(true)
    setModalError('')
    setCourseNotice('')
    try {
      await academicApi.removeMajorCourse(row.id)
      setCourseNotice(`Đã gỡ ${row.course.name} khỏi ${viewing.name}.`)
      setCourses(await academicApi.majorCourses(viewing.id))
      await load()
    } catch (e) {
      setModalError(
        e instanceof Error ? e.message : 'Không gỡ được môn khỏi ngành'
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h2>Ngành học</h2>
          <p className={styles.muted}>
            Thêm, sửa ngành và xem / gỡ môn học trong ngành.
          </p>
        </div>
        <Button onClick={() => openForm(null)} disabled={busy}>
          + Thêm ngành
        </Button>
      </header>
      {error && (
        <p role="alert" className={styles.error}>
          {error}{' '}
          <button type="button" onClick={() => void load()}>
            Tải lại dữ liệu
          </button>
        </p>
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}

      {list.toolbar()}

      <AdminTable
        columns={6}
        loading={loading}
        empty="Không có ngành phù hợp."
        head={
          <tr>
            <th scope="col">Mã ngành</th>
            <th scope="col">Ngành học</th>
            <th scope="col" className={styles.num}>
              Môn học
            </th>
            <th scope="col" className={styles.num}>
              Phòng
            </th>
            <th scope="col">Trạng thái</th>
            <th scope="col" className={styles.actionsCol}>
              Thao tác
            </th>
          </tr>
        }
      >
        {list.visible.map((item) => (
          <tr key={item.id}>
            <td data-label="Mã ngành">
              <code className={styles.code}>{item.code ?? '—'}</code>
            </td>
            <td data-label="Ngành học">
              <strong className={styles.roomName}>{item.name}</strong>
              {item.description && (
                <span className={styles.desc}>{item.description}</span>
              )}
            </td>
            <CountCell
              label="Môn học"
              value={item.courseCount}
              zero="Chưa có"
            />
            <CountCell
              label="Phòng"
              value={rooms && (roomsByMajor.get(item.id) ?? 0)}
              zero="Chưa có"
            />
            <td data-label="Trạng thái">
              <CatalogStatusBadge status={item.status} />
            </td>
            <td data-label="Thao tác">
              <div className={styles.rowActions}>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => openForm(item)}
                >
                  Sửa
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void view(item)}
                >
                  Môn trong ngành
                </Button>
              </div>
            </td>
          </tr>
        ))}
      </AdminTable>

      {list.pagination('ngành')}

      <Modal
        open={showForm}
        busy={busy}
        title={editing ? `Sửa ngành: ${editing.name}` : 'Thêm ngành'}
        onClose={() => setShowForm(false)}
      >
        <form className={styles.form} onSubmit={save}>
          {modalError && (
            <p role="alert" className={styles.error}>
              {modalError}
            </p>
          )}
          <label>
            Mã ngành
            <input
              required
              disabled={!!editing || busy}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={40}
              pattern="[A-Za-z0-9_-]+"
              autoFocus={!editing}
            />
          </label>
          <label>
            Tên ngành
            <input
              required
              minLength={2}
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={busy}
              autoFocus={!!editing}
            />
          </label>
          <label>
            Mô tả
            <textarea
              maxLength={10000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={busy}
            />
          </label>
          {editing && (
            <label>
              Trạng thái
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as 'active' | 'inactive')
                }
                disabled={busy}
              >
                <option value="active">Hoạt động</option>
                <option value="inactive">Không hoạt động</option>
              </select>
            </label>
          )}
          <p className={styles.hint}>Mã ngành giữ nguyên sau khi tạo.</p>
          <div className={styles.modalActions}>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => setShowForm(false)}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Đang lưu…' : 'Lưu ngành'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!viewing}
        busy={busy}
        width={720}
        title={viewing ? `Môn học trong ngành ${viewing.name}` : ''}
        onClose={() => setViewing(null)}
      >
        {modalError && (
          <p role="alert" className={styles.error}>
            {modalError}
          </p>
        )}
        {courseNotice && (
          <p role="status" className={styles.notice}>
            {courseNotice}
          </p>
        )}
        <AdminTable
          columns={5}
          loading={coursesLoading}
          empty="Ngành chưa có môn học nào. Gắn môn vào ngành ở tab Môn học."
          head={
            <tr>
              <th scope="col">Mã môn</th>
              <th scope="col">Môn học</th>
              <th scope="col">Loại</th>
              <th scope="col">Học kỳ</th>
              <th scope="col" className={styles.actionsCol}>
                Thao tác
              </th>
            </tr>
          }
        >
          {courses.map((row) => (
            <tr key={row.id}>
              <td data-label="Mã môn">
                <code className={styles.code}>{row.course.code ?? '—'}</code>
              </td>
              <td data-label="Môn học">{row.course.name}</td>
              <td data-label="Loại">
                <Badge
                  variant={
                    row.courseType === 'required' ? 'primary' : 'default'
                  }
                >
                  {row.courseType === 'required' ? 'Bắt buộc' : 'Tự chọn'}
                </Badge>
              </td>
              <td data-label="Học kỳ">{row.recommendedSemester ?? '—'}</td>
              <td data-label="Thao tác">
                <div className={styles.rowActions}>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void unlink(row)}
                  >
                    Gỡ khỏi ngành
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </AdminTable>
        <div className={styles.modalActions}>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => setViewing(null)}
          >
            Đóng
          </Button>
        </div>
      </Modal>
    </section>
  )
}
