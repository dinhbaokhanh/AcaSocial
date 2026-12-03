"use client";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth/context";
import { useRoom } from "@/lib/rooms/context";
import { roomsApi } from "@/lib/api/rooms";
import { academicApi, type CatalogItem } from "@/lib/api/academic";
import type { MajorCourse, Room, RoomType } from "@/types";
import { Button } from "@/components/ui/Button";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { ROOM_STATUS_LABELS as statusLabels, ROOM_TYPE_LABELS } from "@/lib/constants";
import styles from "./RoomAdmin.module.css";

// Loại phòng được phép tạo mới; phòng "event" cũ vẫn hiển thị nhãn qua ROOM_TYPE_LABELS.
const typeLabels: Record<Exclude<RoomType, "event">, string> = {
  major: ROOM_TYPE_LABELS.major,
  course: ROOM_TYPE_LABELS.course,
  forum: ROOM_TYPE_LABELS.forum,
};
type RoomStatus = Room["status"];
type LifecycleStatus = "active" | "read_only" | "archived";

const STATUS_BADGE: Record<RoomStatus, BadgeVariant> = {
  draft: "muted",
  active: "verified",
  read_only: "warning",
  archived: "default",
};
const TYPE_BADGE: Record<RoomType, BadgeVariant> = {
  major: "primary",
  course: "faculty",
  forum: "ai",
  event: "default",
};
const STATUS_HINT: Record<RoomStatus, string> = {
  draft: "Phòng chưa được công bố.",
  active: "Người dùng xem và đăng bài bình thường.",
  read_only: "Người dùng vẫn xem được nhưng không thể đăng bài mới.",
  archived: "Phòng được cất đi, ẩn khỏi danh sách phòng đang hoạt động.",
};
// Các bước chuyển trạng thái hợp lệ (khớp quy tắc backend: active → read_only → archived, mở lại về active).
const NEXT_STATUS: Record<RoomStatus, LifecycleStatus[]> = {
  draft: ["active"],
  active: ["read_only"],
  read_only: ["archived", "active"],
  archived: ["active"],
};
const ACTION_LABEL: Record<LifecycleStatus, string> = {
  active: "Mở lại / kích hoạt",
  read_only: "Chuyển sang chỉ đọc",
  archived: "Lưu trữ",
};
const PAGE_SIZES = [10, 20, 50];

const dateFmt = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
const formatDate = (value?: string) => (value ? dateFmt.format(new Date(value)) : "—");

export function RoomAdmin() {
  const { user, isLoading } = useAuth();
  const { refresh } = useRoom();
  const [rooms, setRooms] = useState<Room[]>([]),
    [majors, setMajors] = useState<CatalogItem[]>([]),
    [courses, setCourses] = useState<MajorCourse[]>([]);
  const [editing, setEditing] = useState<Room | null>(null),
    [showForm, setShowForm] = useState(false);
  const [name, setName] = useState(""),
    [description, setDescription] = useState("");
  const [roomType, setRoomType] = useState<RoomType>("forum"),
    [majorId, setMajorId] = useState(""),
    [parentId, setParentId] = useState(""),
    [contextId, setContextId] = useState("");
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [modalError, setModalError] = useState("");
  const [statusFilter, setStatusFilter] = useState<RoomStatus | "">(""),
    [typeFilter, setTypeFilter] = useState<RoomType | "">(""),
    [query, setQuery] = useState(""),
    [sort, setSort] = useState<"newest" | "oldest" | "name">("newest"),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(10);
  const [lifecycleRoom, setLifecycleRoom] = useState<Room | null>(null),
    [target, setTarget] = useState<LifecycleStatus | "">(""),
    [reason, setReason] = useState("");

  const load = useCallback(async () => {
    try {
      const items = await roomsApi.list();
      setRooms(items);
      await refresh();
    } finally {
      setLoading(false);
    }
  }, [refresh]);
  useEffect(() => {
    if (user?.role !== "admin") return;
    void Promise.all([load(), academicApi.majors().then(setMajors)]).catch((e) =>
      setError(e instanceof Error ? e.message : "Không tải được dữ liệu"),
    );
  }, [user?.role, load]);

  const parentMajor = rooms.find((r) => r.id === parentId)?.academicBinding?.majorId;
  useEffect(() => {
    let active = true;
    if (roomType !== "course" || !parentMajor) return;
    void academicApi
      .majorCourses(parentMajor)
      .then((rows) => {
        if (active) setCourses(rows);
      })
      .catch((e) => {
        if (active) setModalError(String(e));
      });
    return () => {
      active = false;
    };
  }, [roomType, parentMajor]);

  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const statusCounts = useMemo(() => {
    const counts: Record<RoomStatus, number> = { draft: 0, active: 0, read_only: 0, archived: 0 };
    for (const r of rooms) counts[r.status] += 1;
    return counts;
  }, [rooms]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rooms.filter(
      (r) =>
        (!statusFilter || r.status === statusFilter) &&
        (!typeFilter || r.roomType === typeFilter) &&
        (!q || r.name.toLowerCase().includes(q) || r.description?.toLowerCase().includes(q)),
    );
    const time = (r: Room) => (r.createdAt ? Date.parse(r.createdAt) : 0);
    return list.sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "vi")
        : sort === "newest"
          ? time(b) - time(a)
          : time(a) - time(b),
    );
  }, [rooms, statusFilter, typeFilter, query, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);

  function openForm(room: Room | null) {
    setEditing(room);
    setName(room?.name ?? "");
    setDescription(room?.description ?? "");
    setRoomType(room?.roomType ?? "forum");
    setParentId(room?.parentDiscussionRoomId ?? "");
    setMajorId(room?.academicBinding?.majorId ?? "");
    setContextId(room?.academicBinding?.majorCourseId ?? "");
    setModalError("");
    setNotice("");
    setShowForm(true);
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setModalError("");
    setNotice("");
    try {
      if (editing)
        await roomsApi.update(editing.id, { name: name.trim(), description: description.trim() });
      else {
        await roomsApi.create({
          name: name.trim(),
          description: description.trim(),
          roomType,
          ...(roomType === "major" ? { majorId } : {}),
          ...(roomType === "course" ? { parentDiscussionRoomId: parentId, majorCourseId: contextId } : {}),
        });
        // Phòng mới nằm ở đầu danh sách khi sắp xếp "Mới nhất".
        setSort("newest");
        setStatusFilter("");
        setTypeFilter("");
        setQuery("");
        setPage(1);
      }
      setShowForm(false);
      setNotice(editing ? "Đã cập nhật phòng thảo luận." : "Đã tạo phòng thảo luận mới.");
      await load();
    } catch (e) {
      setModalError(e instanceof Error ? e.message : "Không lưu được phòng thảo luận");
    } finally {
      setBusy(false);
    }
  }

  function openLifecycle(room: Room) {
    setLifecycleRoom(room);
    setTarget("");
    setReason("");
    setModalError("");
    setNotice("");
  }
  async function changeLifecycle(e: FormEvent) {
    e.preventDefault();
    if (!lifecycleRoom || !target) return;
    if (reason.trim().length < 3) {
      setModalError("Vui lòng nhập lý do ít nhất 3 ký tự.");
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      await roomsApi.status(lifecycleRoom.id, target, reason.trim());
      setLifecycleRoom(null);
      setNotice(
        `Đã chuyển "${lifecycleRoom.name}" sang ${statusLabels[target]}. Nội dung cũ được giữ lại.`,
      );
      await load();
    } catch (e) {
      setModalError(e instanceof Error ? e.message : "Không cập nhật được phòng thảo luận");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <p>Đang kiểm tra quyền…</p>;
  if (user?.role !== "admin") return <p>Bạn không có quyền truy cập.</p>;

  const resetPage = () => setPage(1);
  const activeChildren = lifecycleRoom
    ? rooms.filter((r) => r.parentDiscussionRoomId === lifecycleRoom.id && r.status === "active")
    : [];

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Quản lý phòng thảo luận</h1>
          <p className={styles.muted}>
            Thêm, sửa, chuyển chỉ đọc, lưu trữ hoặc mở lại phòng thảo luận; bài viết cũ được giữ nguyên.
          </p>
          <Link href="/admin/courses" className={styles.link}>
            Quản lý danh mục học thuật →
          </Link>
        </div>
        <Button disabled={busy} onClick={() => openForm(null)}>
          + Thêm phòng thảo luận
        </Button>
      </header>

      {error && (
        <p role="alert" className={styles.error}>
          {error}{" "}
          <button type="button" onClick={() => void load().then(() => setError("")).catch((e) => setError(String(e)))}>
            Tải lại dữ liệu
          </button>
        </p>
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}

      <div className={styles.summary} role="group" aria-label="Lọc nhanh theo trạng thái">
        <button
          type="button"
          className={`${styles.stat} ${statusFilter === "" ? styles.statActive : ""}`}
          onClick={() => {
            setStatusFilter("");
            resetPage();
          }}
        >
          <span>Tất cả</span>
          <strong>{rooms.length}</strong>
        </button>
        {(Object.keys(statusLabels) as RoomStatus[])
          .filter((s) => s !== "draft" || statusCounts.draft > 0)
          .map((s) => (
            <button
              key={s}
              type="button"
              className={`${styles.stat} ${styles[`stat_${s}`]} ${statusFilter === s ? styles.statActive : ""}`}
              onClick={() => {
                setStatusFilter(statusFilter === s ? "" : s);
                resetPage();
              }}
            >
              <span>{statusLabels[s]}</span>
              <strong>{statusCounts[s]}</strong>
            </button>
          ))}
      </div>

      <div className={styles.toolbar}>
        <label className={styles.search}>
          Tìm kiếm
          <input
            type="search"
            placeholder="Tên hoặc mô tả phòng…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              resetPage();
            }}
          />
        </label>
        <label>
          Loại phòng
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as RoomType | "");
              resetPage();
            }}
          >
            <option value="">Tất cả</option>
            {Object.entries(ROOM_TYPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Trạng thái
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as RoomStatus | "");
              resetPage();
            }}
          >
            <option value="">Tất cả</option>
            {Object.entries(statusLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sắp xếp
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="newest">Mới tạo trước</option>
            <option value="oldest">Cũ nhất trước</option>
            <option value="name">Tên A → Z</option>
          </select>
        </label>
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Phòng thảo luận</th>
              <th scope="col">Loại phòng</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Thuộc phòng</th>
              <th scope="col" className={styles.num}>
                Bài viết
              </th>
              <th scope="col">Ngày tạo</th>
              <th scope="col" className={styles.actionsCol}>
                Thao tác
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className={styles.empty}>
                  Đang tải…
                </td>
              </tr>
            ) : !visible.length ? (
              <tr>
                <td colSpan={7} className={styles.empty}>
                  Không có phòng thảo luận phù hợp.
                </td>
              </tr>
            ) : (
              visible.map((room) => {
                const parent = room.parentDiscussionRoomId ? roomById.get(room.parentDiscussionRoomId) : null;
                return (
                  <tr key={room.id}>
                    <td data-label="Phòng thảo luận">
                      <strong className={styles.roomName}>{room.name}</strong>
                      {room.description && <span className={styles.desc}>{room.description}</span>}
                    </td>
                    <td data-label="Loại phòng">
                      <Badge variant={TYPE_BADGE[room.roomType]}>{ROOM_TYPE_LABELS[room.roomType]}</Badge>
                    </td>
                    <td data-label="Trạng thái">
                      <Badge variant={STATUS_BADGE[room.status]}>{statusLabels[room.status]}</Badge>
                    </td>
                    <td data-label="Thuộc phòng">{parent?.name ?? "—"}</td>
                    <td data-label="Bài viết" className={styles.num}>
                      {room.postCount ?? 0}
                    </td>
                    <td data-label="Ngày tạo">{formatDate(room.createdAt)}</td>
                    <td data-label="Thao tác">
                      <div className={styles.rowActions}>
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => openForm(room)}>
                          Sửa
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => openLifecycle(room)}>
                          Sửa trạng thái phòng thảo luận
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <nav className={styles.pagination} aria-label="Phân trang">
        <span className={styles.muted}>
          {filtered.length
            ? `Hiển thị ${(current - 1) * pageSize + 1}–${Math.min(current * pageSize, filtered.length)} / ${filtered.length} phòng`
            : "0 phòng"}
        </span>
        <div className={styles.pager}>
          <Button size="sm" variant="ghost" disabled={current <= 1} onClick={() => setPage(current - 1)}>
            ‹ Trước
          </Button>
          {Array.from({ length: pages }, (_, i) => i + 1)
            .filter((p) => p === 1 || p === pages || Math.abs(p - current) <= 1)
            .map((p, i, arr) => (
              <span key={p} className={styles.pageGroup}>
                {i > 0 && p - arr[i - 1] > 1 && <span className={styles.muted}>…</span>}
                <button
                  type="button"
                  className={`${styles.pageBtn} ${p === current ? styles.pageBtnActive : ""}`}
                  aria-current={p === current ? "page" : undefined}
                  onClick={() => setPage(p)}
                >
                  {p}
                </button>
              </span>
            ))}
          <Button size="sm" variant="ghost" disabled={current >= pages} onClick={() => setPage(current + 1)}>
            Sau ›
          </Button>
        </div>
        <label className={styles.pageSize}>
          Mỗi trang
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              resetPage();
            }}
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </nav>

      {/* Popup sửa / thêm phòng */}
      <Modal
        open={showForm}
        busy={busy}
        title={editing ? `Sửa phòng: ${editing.name}` : "Thêm phòng thảo luận"}
        onClose={() => setShowForm(false)}
      >
        <form className={styles.form} onSubmit={save}>
          {modalError && (
            <p role="alert" className={styles.error}>
              {modalError}
            </p>
          )}
          <label>
            Tên phòng
            <input
              required
              minLength={3}
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={busy}
              autoFocus
            />
          </label>
          <label>
            Loại phòng
            <select
              value={roomType}
              disabled={busy || !!editing}
              onChange={(e) => {
                setRoomType(e.target.value as RoomType);
                setParentId("");
                setContextId("");
                setCourses([]);
              }}
            >
              {(editing ? Object.entries(ROOM_TYPE_LABELS) : Object.entries(typeLabels)).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {!editing && roomType === "major" && (
            <label>
              Ngành học
              <select required value={majorId} disabled={busy} onChange={(e) => setMajorId(e.target.value)}>
                <option value="">Chọn ngành</option>
                {majors
                  .filter((m) => m.status === "active")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {!editing && roomType === "course" && (
            <>
              <label>
                Phòng ngành cha
                <select
                  required
                  value={parentId}
                  disabled={busy}
                  onChange={(e) => {
                    setParentId(e.target.value);
                    setContextId("");
                    setCourses([]);
                  }}
                >
                  <option value="">Chọn phòng ngành</option>
                  {rooms
                    .filter((r) => r.roomType === "major" && r.status === "active")
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Môn thuộc ngành
                <select
                  required
                  value={contextId}
                  disabled={busy || !parentId}
                  onChange={(e) => setContextId(e.target.value)}
                >
                  <option value="">Chọn môn</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.course.code} · {c.course.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className={styles.hint}>
                Nếu chưa có môn trong ngành, hãy thêm hoặc gắn môn ở trang quản lý môn học.
              </p>
            </>
          )}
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
            <p className={styles.hint}>Giữ nguyên loại phòng và liên kết học thuật để bảo toàn nội dung.</p>
          )}
          <div className={styles.modalActions}>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setShowForm(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Đang lưu…" : "Lưu phòng thảo luận"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Popup xem / sửa trạng thái phòng */}
      <Modal
        open={!!lifecycleRoom}
        busy={busy}
        title="Sửa trạng thái phòng thảo luận"
        onClose={() => setLifecycleRoom(null)}
      >
        {lifecycleRoom && (
          <form className={styles.form} onSubmit={changeLifecycle}>
            <dl className={styles.details}>
              <dt>Phòng</dt>
              <dd>
                <strong>{lifecycleRoom.name}</strong>
              </dd>
              <dt>Loại phòng</dt>
              <dd>
                <Badge variant={TYPE_BADGE[lifecycleRoom.roomType]}>
                  {ROOM_TYPE_LABELS[lifecycleRoom.roomType]}
                </Badge>
              </dd>
              <dt>Trạng thái hiện tại</dt>
              <dd>
                <Badge variant={STATUS_BADGE[lifecycleRoom.status]}>{statusLabels[lifecycleRoom.status]}</Badge>{" "}
                <span className={styles.muted}>{STATUS_HINT[lifecycleRoom.status]}</span>
              </dd>
              <dt>Bài viết</dt>
              <dd>{lifecycleRoom.postCount ?? 0} (không bị xóa khi đổi trạng thái)</dd>
              <dt>Cập nhật lần cuối</dt>
              <dd>{formatDate(lifecycleRoom.updatedAt)}</dd>
            </dl>
            {activeChildren.length > 0 && (
              <p className={styles.notice}>
                Phòng này có {activeChildren.length} phòng con đang hoạt động. Đổi trạng thái phòng cha không tự
                đổi phòng con.
              </p>
            )}
            {modalError && (
              <p role="alert" className={styles.error}>
                {modalError}
              </p>
            )}
            <fieldset className={styles.choices} disabled={busy}>
              <legend>Chuyển sang</legend>
              {NEXT_STATUS[lifecycleRoom.status].map((s) => (
                <label key={s} className={`${styles.choice} ${target === s ? styles.choiceActive : ""}`}>
                  <input
                    type="radio"
                    name="target-status"
                    value={s}
                    checked={target === s}
                    onChange={() => setTarget(s)}
                  />
                  <span>
                    <strong>{ACTION_LABEL[s]}</strong>
                    <span className={styles.muted}>{STATUS_HINT[s]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <label>
              Lý do
              <textarea
                required
                minLength={3}
                maxLength={1000}
                value={reason}
                disabled={busy}
                placeholder="Ghi lại lý do để tiện tra cứu sau này…"
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <div className={styles.modalActions}>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setLifecycleRoom(null)}>
                Đóng
              </Button>
              <Button type="submit" disabled={busy || !target}>
                {busy ? "Đang cập nhật…" : "Cập nhật trạng thái"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </section>
  );
}
