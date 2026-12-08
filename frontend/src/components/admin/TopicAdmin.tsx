'use client'
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react'
import { academicApi, type Topic, type TopicItem } from '@/lib/api/academic'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import {
  AdminTable,
  CatalogStatusBadge,
  CountCell,
  useCatalogList,
} from './AdminList'
import styles from './AdminList.module.css'

export function TopicAdmin() {
  const [topics, setTopics] = useState<TopicItem[]>([]),
    [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<Topic | null>(null),
    [showForm, setShowForm] = useState(false)
  const [code, setCode] = useState(''),
    [name, setName] = useState(''),
    [description, setDescription] = useState(''),
    [keywords, setKeywords] = useState(''),
    [parentId, setParentId] = useState(''),
    [status, setStatus] = useState<'active' | 'inactive'>('active')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [modalError, setModalError] = useState(''),
    [notice, setNotice] = useState('')
  const list = useCatalogList(topics)
  const nameById = useMemo(
    () => new Map(topics.map((t) => [t.id, t.name])),
    [topics]
  )

  const load = useCallback(async () => {
    try {
      setTopics(await academicApi.topics())
      setError('')
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Không tải được danh sách chủ đề'
      )
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  function openForm(item: Topic | null) {
    setEditing(item)
    setCode(item?.code ?? '')
    setName(item?.name ?? '')
    setDescription(item?.description ?? '')
    setKeywords(item?.keywords.join(', ') ?? '')
    setParentId(item?.parentTopicId ?? '')
    setStatus(item?.status ?? 'active')
    setModalError('')
    setNotice('')
    setShowForm(true)
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setModalError('')
    const body = {
      name: name.trim(),
      description: description.trim(),
      keywords: keywords.split(','),
      parentTopicId: parentId || null,
    }
    try {
      if (editing)
        await academicApi.updateTopic(editing.id, { ...body, status })
      else {
        await academicApi.createTopic({
          ...body,
          code: code.trim().toUpperCase(),
        })
        list.showNewest()
      }
      setShowForm(false)
      setNotice(editing ? 'Đã cập nhật chủ đề.' : 'Đã thêm chủ đề mới.')
      await load()
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'Không lưu được chủ đề')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h2>Chủ đề học thuật</h2>
          <p className={styles.muted}>
            Chủ đề dùng để mô tả nội dung của môn học. Gán chủ đề cho môn ở tab
            Môn học.
          </p>
        </div>
        <Button onClick={() => openForm(null)} disabled={busy}>
          + Thêm chủ đề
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
        empty="Không có chủ đề phù hợp."
        head={
          <tr>
            <th scope="col">Mã</th>
            <th scope="col">Chủ đề</th>
            <th scope="col">Chủ đề cha</th>
            <th scope="col" className={styles.num}>
              Môn học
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
            <td data-label="Mã">
              <code className={styles.code}>{item.code}</code>
            </td>
            <td data-label="Chủ đề">
              <strong className={styles.roomName}>{item.name}</strong>
              {item.description && (
                <span className={styles.desc}>{item.description}</span>
              )}
              {item.keywords.length > 0 && (
                <span className={styles.desc}>
                  Từ khóa: {item.keywords.join(', ')}
                </span>
              )}
            </td>
            <td data-label="Chủ đề cha">
              {(item.parentTopicId && nameById.get(item.parentTopicId)) || '—'}
            </td>
            <CountCell
              label="Môn học"
              value={item.courseCount}
              zero="Chưa gắn"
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
              </div>
            </td>
          </tr>
        ))}
      </AdminTable>

      {list.pagination('chủ đề')}

      <Modal
        open={showForm}
        busy={busy}
        title={editing ? `Sửa chủ đề: ${editing.name}` : 'Thêm chủ đề'}
        onClose={() => setShowForm(false)}
      >
        <form className={styles.form} onSubmit={save}>
          {modalError && (
            <p role="alert" className={styles.error}>
              {modalError}
            </p>
          )}
          <label>
            Mã chủ đề
            <input
              required
              disabled={!!editing || busy}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={80}
              pattern="[A-Za-z0-9_-]+"
              autoFocus={!editing}
            />
          </label>
          <label>
            Tên chủ đề
            <input
              required
              minLength={2}
              maxLength={160}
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
          <label>
            Từ khóa
            <input
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="Cách nhau bằng dấu phẩy, ví dụ: đệ quy, quy hoạch động"
              disabled={busy}
            />
          </label>
          <label>
            Chủ đề cha
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              disabled={busy}
            >
              <option value="">Không có</option>
              {topics
                .filter((t) => t.id !== editing?.id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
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
          <p className={styles.hint}>Mã chủ đề giữ nguyên sau khi tạo.</p>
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
              {busy ? 'Đang lưu…' : 'Lưu chủ đề'}
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  )
}
