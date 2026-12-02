"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { academicApi, type CatalogItem } from "@/lib/api/academic";
import { useConfirm } from "@/lib/confirm/context";
import { Button } from "@/components/ui/Button";
import type { MajorCourse } from "@/types";
import styles from "./CatalogAdmin.module.css";

export function MajorAdmin() {
  const { confirm } = useConfirm();
  const [majors, setMajors] = useState<CatalogItem[]>([]),
    [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<CatalogItem | null>(null),
    [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState(""),
    [name, setName] = useState(""),
    [description, setDescription] = useState(""),
    [status, setStatus] = useState<"active" | "inactive">("active");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [viewing, setViewing] = useState<CatalogItem | null>(null),
    [courses, setCourses] = useState<MajorCourse[]>([]);
  const load = useCallback(async () => {
    try {
      setMajors(await academicApi.majors());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được danh sách ngành");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  function form(item: CatalogItem | null) {
    setEditing(item);
    setCode(item?.code ?? "");
    setName(item?.name ?? "");
    setDescription(item?.description ?? "");
    setStatus(item?.status ?? "active");
    setShowForm(true);
    setError("");
    setNotice("");
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (editing)
        await academicApi.updateMajor(editing.id, {
          name: name.trim(),
          description: description.trim(),
          status,
        });
      else
        await academicApi.createMajor({
          code: code.trim().toUpperCase(),
          name: name.trim(),
          description: description.trim(),
        });
      setShowForm(false);
      setNotice("Đã lưu ngành.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được ngành");
    } finally {
      setBusy(false);
    }
  }
  async function view(item: CatalogItem) {
    setViewing(item);
    setCourses([]);
    setError("");
    try {
      setCourses(await academicApi.majorCourses(item.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được môn của ngành");
    }
  }
  async function unlink(row: MajorCourse) {
    if (!viewing) return;
    if (
      !(await confirm({
        title: `Gỡ “${row.course.name}” khỏi ngành?`,
        message:
          "Môn học vẫn còn trong danh mục. Phòng thảo luận đang gắn với môn này trong ngành sẽ mất ngữ cảnh học thuật.",
        confirmLabel: "Gỡ khỏi ngành",
        danger: true,
      }))
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await academicApi.removeMajorCourse(row.id);
      setNotice(`Đã gỡ ${row.course.name} khỏi ${viewing.name}.`);
      setCourses(await academicApi.majorCourses(viewing.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không gỡ được môn khỏi ngành");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h2>Ngành học</h2>
          <p>Thêm, sửa ngành và gỡ môn học khỏi ngành.</p>
        </div>
        <Button onClick={() => form(null)} disabled={busy}>
          Thêm ngành
        </Button>
      </header>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      {showForm && (
        <form className={styles.form} onSubmit={save}>
          <h2>{editing ? "Sửa ngành" : "Thêm ngành"}</h2>
          <label>
            Mã ngành
            <input
              required
              disabled={!!editing || busy}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={40}
              pattern="[A-Za-z0-9_-]+"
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
                onChange={(e) => setStatus(e.target.value as "active" | "inactive")}
                disabled={busy}
              >
                <option value="active">Hoạt động</option>
                <option value="inactive">Ngừng hoạt động</option>
              </select>
            </label>
          )}
          <p>Mã ngành giữ nguyên sau khi tạo.</p>
          <div className={styles.actions}>
            <Button type="submit" disabled={busy}>
              {busy ? "Đang lưu…" : "Lưu ngành"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => setShowForm(false)}
            >
              Hủy
            </Button>
          </div>
        </form>
      )}
      {viewing && (
        <section className={styles.form}>
          <h2>Môn học trong ngành {viewing.name}</h2>
          {!courses.length && <p>Ngành chưa có môn học nào.</p>}
          {courses.map((row) => (
            <article className={styles.item} key={row.id}>
              <div>
                <strong>
                  {row.course.code ?? "Chưa có mã"} · {row.course.name}
                </strong>
                <p>
                  {row.courseType === "required" ? "Bắt buộc" : "Tự chọn"}
                  {row.recommendedSemester
                    ? ` · Học kỳ ${row.recommendedSemester}`
                    : ""}
                </p>
              </div>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => void unlink(row)}
              >
                Gỡ khỏi ngành
              </Button>
            </article>
          ))}
          <div className={styles.actions}>
            <Button variant="ghost" disabled={busy} onClick={() => setViewing(null)}>
              Đóng
            </Button>
          </div>
        </section>
      )}
      {loading ? (
        <p>Đang tải…</p>
      ) : (
        <div className={styles.list}>
          {!majors.length && <p>Chưa có ngành.</p>}
          {majors.map((item) => (
            <article className={styles.item} key={item.id}>
              <div>
                <strong>
                  {item.code ?? "Chưa có mã"} · {item.name}
                </strong>
                <p>{item.description}</p>
                <small>
                  {item.status === "active" ? "Hoạt động" : "Ngừng hoạt động"}
                </small>
              </div>
              <div className={styles.actions}>
                <Button variant="outline" disabled={busy} onClick={() => form(item)}>
                  Sửa
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => void view(item)}>
                  Môn trong ngành
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
