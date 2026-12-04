'use client'
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react'
import Link from 'next/link'
import { useAuth } from '@/lib/auth/context'
import {
  academicApi,
  type CatalogItem,
  type CourseItem,
  type Topic,
} from '@/lib/api/academic'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import {
  AdminTable,
  CatalogStatusBadge,
  CountCell,
  useCatalogList,
  useRoomList,
} from './AdminList'
import styles from './AdminList.module.css'

export function CourseAdmin() {
  const { user, isLoading } = useAuth()
  const [items, setItems] = useState<CourseItem[]>([]),
    [majors, setMajors] = useState<CatalogItem[]>([]),
    [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<CatalogItem | null>(null),
    [showForm, setShowForm] = useState(false)
  const [code, setCode] = useState(''),
    [name, setName] = useState(''),
    [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [modalError, setModalError] = useState(''),
    [notice, setNotice] = useState('')
  const [linking, setLinking] = useState<CatalogItem | null>(null),
    [majorId, setMajorId] = useState(''),
    [courseType, setCourseType] = useState<'required' | 'elective'>('required')
  // Gán chủ đề cho môn: topicId -> relevanceWeight hiện tại.
  const [topicCourse, setTopicCourse] = useState<CatalogItem | null>(null),
    [allTopics, setAllTopics] = useState<Topic[]>([]),
    [chosen, setChosen] = useState<Map<string, number>>(new Map()),
    [topicsLoading, setTopicsLoading] = useState(false),
    [topicQuery, setTopicQuery] = useState('')
  const list = useCatalogList(items)
  const rooms = useRoomList()
  // Phòng môn học gắn với liên kết ngành – môn, không gắn trực tiếp với môn.
  const roomsByLink = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of rooms ?? []) {
      const link = r.academicBinding?.majorCourseId
      if (link) counts.set(link, (counts.get(link) ?? 0) + 1)
    }
    return counts
  }, [rooms])

  const load = useCallback(async () => {
    try {
      setItems(await academicApi.courses())
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    if (user?.role !== 'admin') return
    let active = true
    void Promise.all([
      load(),
      academicApi.majors().then((data) => {
        if (active) setMajors(data.filter((m) => m.status === 'active'))
      }),
    ]).catch((e) => {
      if (active)
        setError(e instanceof Error ? e.message : 'Không tải được dữ liệu')
    })
    return () => {
      active = false
    }
  }, [user?.role, load])

  function openForm(item: CatalogItem | null) {
    setEditing(item)
    setCode(item?.code ?? '')
    setName(item?.name ?? '')
    setDescription(item?.description ?? '')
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
        await academicApi.updateCourse(editing.id, {
          name: name.trim(),
          description: description.trim(),
          expectedVersion: editing.metadataVersion,
        })
      else {
        await academicApi.createCourse({
          code: code.trim().toUpperCase(),
          name: name.trim(),
          description: description.trim(),
        })
        list.showNewest()
      }
      setShowForm(false)
      setNotice(
        editing
          ? 'Đã cập nhật môn học. Tên phòng thảo luận liên quan được giữ nguyên.'
          : 'Đã thêm môn học mới. Gắn môn vào ít nhất một ngành để môn hoạt động.'
      )
      await load()
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'Không lưu được môn học')
    } finally {
      setBusy(false)
    }
  }

  function openLink(item: CatalogItem) {
    setLinking(item)
    setMajorId('')
    setCourseType('required')
    setModalError('')
    setNotice('')
  }
  async function link(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!linking) return
    const data = new FormData(e.currentTarget)
    setBusy(true)
    setModalError('')
    try {
      await academicApi.addMajorCourse({
        courseId: linking.id,
        majorId,
        courseType,
        ...(data.get('credits')
          ? { credits: Number(data.get('credits')) }
          : {}),
        ...(data.get('semester')
          ? { recommendedSemester: Number(data.get('semester')) }
          : {}),
      })
      const major = majors.find((m) => m.id === majorId)
      setLinking(null)
      setNotice(
        `Đã gắn “${linking.name}” vào ngành ${major?.name ?? ''}${linking.status !== 'active' ? ', môn đã chuyển sang hoạt động' : ''}. Có thể tạo phòng môn học ở trang Quản lý phòng thảo luận.`
      )
      await load()
    } catch (e) {
      setModalError(
        e instanceof Error ? e.message : 'Không gắn được môn vào ngành'
      )
    } finally {
      setBusy(false)
    }
  }

  async function openTopics(item: CatalogItem) {
    setTopicCourse(item)
    setChosen(new Map())
    setTopicQuery('')
    setTopicsLoading(true)
    setModalError('')
    setNotice('')
    try {
      const [topics, current] = await Promise.all([
        academicApi.topics(),
        academicApi.courseTopics(item.id),
      ])
      setAllTopics(topics.filter((t) => t.status === 'active'))
      setChosen(
        new Map(current.map((row) => [row.topicId, row.relevanceWeight]))
      )
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'Không tải được chủ đề')
    } finally {
      setTopicsLoading(false)
    }
  }
  function toggleTopic(id: string) {
    setChosen((current) => {
      const next = new Map(current)
      if (next.has(id)) next.delete(id)
      else next.set(id, 1)
      return next
    })
  }
  async function saveTopics() {
    if (!topicCourse) return
    setBusy(true)
    setModalError('')
    try {
      await academicApi.setCourseTopics(
        topicCourse.id,
        [...chosen].map(([topicId, relevanceWeight]) => ({
          topicId,
          relevanceWeight,
        }))
      )
      setNotice(`Đã lưu ${chosen.size} chủ đề cho ${topicCourse.name}.`)
      setTopicCourse(null)
      await load()
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'Không lưu được chủ đề')
    } finally {
      setBusy(false)
    }
  }

  if (isLoading) return <p>Đang kiểm tra quyền…</p>
  if (user?.role !== 'admin') return <p>Bạn không có quyền truy cập.</p>

  const q = topicQuery.trim().toLowerCase()
  const shownTopics = allTopics.filter(
    (t) =>
      !q || t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q)
  )

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h2>Môn học</h2>
          <p className={styles.muted}>
            Thêm, sửa môn học, gắn môn vào ngành và gán chủ đề.
          </p>
        </div>
        <Button onClick={() => openForm(null)} disabled={busy}>
          + Thêm môn học
        </Button>
      </header>
      {error && (
        <p role="alert" className={styles.error}>
          {error}{' '}
          <button
            type="button"
            onClick={() =>
              void load()
                .then(() => setError(''))
                .catch((e) => setError(String(e)))
            }
          >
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
        columns={7}
        loading={loading}
        empty="Không có môn học phù hợp."
        head={
          <tr>
            <th scope="col">Mã môn</th>
            <th scope="col">Môn học</th>
            <th scope="col" className={styles.num}>
              Ngành
            </th>
            <th scope="col" className={styles.num}>
              Chủ đề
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
            <td data-label="Mã môn">
              <code className={styles.code}>{item.code ?? '—'}</code>
            </td>
            <td data-label="Môn học">
              <strong className={styles.roomName}>{item.name}</strong>
              {item.description && (
                <span className={styles.desc}>{item.description}</span>
              )}
            </td>
            <CountCell label="Ngành" value={item.majorCount} zero="Chưa gắn" />
            <CountCell label="Chủ đề" value={item.topicCount} zero="Chưa có" />
            <CountCell
              label="Phòng"
              value={
                rooms &&
                item.majorCourseIds.reduce(
                  (sum, id) => sum + (roomsByLink.get(id) ?? 0),
                  0
                )
              }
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
                  onClick={() => openLink(item)}
                >
                  Gắn ngành
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void openTopics(item)}
                >
                  Chủ đề
                </Button>
              </div>
            </td>
          </tr>
        ))}
      </AdminTable>

      {list.pagination('môn học')}

      {/* Popup thêm / sửa môn */}
      <Modal
        open={showForm}
        busy={busy}
        title={editing ? `Sửa môn: ${editing.name}` : 'Thêm môn học'}
        onClose={() => setShowForm(false)}
      >
        <form className={styles.form} onSubmit={save}>
          {modalError && (
            <p role="alert" className={styles.error}>
              {modalError}
            </p>
          )}
          <label>
            Mã môn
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
            Tên môn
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
          <p className={styles.hint}>
            Mã môn giữ nguyên sau khi tạo. Sửa tên môn không tự đổi tên phòng
            thảo luận.
            {!editing &&
              ' Môn mới ở trạng thái không hoạt động cho tới khi được gắn vào một ngành.'}
          </p>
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
              {busy ? 'Đang lưu…' : 'Lưu môn học'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Popup gắn môn vào ngành */}
      <Modal
        open={!!linking}
        busy={busy}
        title={linking ? `Gắn “${linking.name}” vào ngành` : ''}
        onClose={() => setLinking(null)}
      >
        <form className={styles.form} onSubmit={link}>
          {modalError && (
            <p role="alert" className={styles.error}>
              {modalError}
            </p>
          )}
          <label>
            Ngành
            <select
              required
              value={majorId}
              onChange={(e) => setMajorId(e.target.value)}
              disabled={busy}
            >
              <option value="">Chọn ngành</option>
              {majors.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code ? `${m.code} · ` : ''}
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Loại môn
            <select
              value={courseType}
              onChange={(e) =>
                setCourseType(e.target.value as 'required' | 'elective')
              }
              disabled={busy}
            >
              <option value="required">Bắt buộc</option>
              <option value="elective">Tự chọn</option>
            </select>
          </label>
          <div className={styles.twoCols}>
            <label>
              Tín chỉ
              <input
                name="credits"
                type="number"
                min={0}
                max={50}
                disabled={busy}
              />
            </label>
            <label>
              Học kỳ đề xuất
              <input
                name="semester"
                type="number"
                min={1}
                max={20}
                disabled={busy}
              />
            </label>
          </div>
          <div className={styles.modalActions}>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => setLinking(null)}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Đang gắn…' : 'Gắn vào ngành'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Popup gán chủ đề */}
      <Modal
        open={!!topicCourse}
        busy={busy}
        title={topicCourse ? `Chủ đề của “${topicCourse.name}”` : ''}
        onClose={() => setTopicCourse(null)}
      >
        <div className={styles.form}>
          {modalError && (
            <p role="alert" className={styles.error}>
              {modalError}
            </p>
          )}
          {topicsLoading ? (
            <p className={styles.muted}>Đang tải chủ đề…</p>
          ) : !allTopics.length ? (
            <p className={styles.muted}>
              Chưa có chủ đề đang hoạt động. Hãy thêm ở tab Chủ đề.
            </p>
          ) : (
            <>
              <label>
                Tìm chủ đề
                <input
                  type="search"
                  placeholder="Mã hoặc tên chủ đề…"
                  value={topicQuery}
                  onChange={(e) => setTopicQuery(e.target.value)}
                />
              </label>
              <fieldset className={styles.checkList} disabled={busy}>
                <legend className={styles.muted}>
                  Đã chọn {chosen.size}/{allTopics.length}
                </legend>
                {shownTopics.map((t) => (
                  <label
                    key={t.id}
                    className={`${styles.choice} ${chosen.has(t.id) ? styles.choiceActive : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={chosen.has(t.id)}
                      onChange={() => toggleTopic(t.id)}
                    />
                    <span>
                      <strong>{t.name}</strong>
                      <code className={styles.code}>{t.code}</code>
                    </span>
                  </label>
                ))}
                {!shownTopics.length && (
                  <p className={styles.muted}>Không có chủ đề phù hợp.</p>
                )}
              </fieldset>
            </>
          )}
          <div className={styles.modalActions}>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => setTopicCourse(null)}
            >
              Hủy
            </Button>
            <Button
              disabled={busy || topicsLoading}
              onClick={() => void saveTopics()}
            >
              {busy ? 'Đang lưu…' : `Lưu chủ đề (${chosen.size})`}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  )
}
