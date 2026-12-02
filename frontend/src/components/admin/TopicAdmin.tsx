"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { academicApi, type Topic } from "@/lib/api/academic";
import { Button } from "@/components/ui/Button";
import styles from "./CatalogAdmin.module.css";

export function TopicAdmin() {
  const [topics, setTopics] = useState<Topic[]>([]),
    [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Topic | null>(null),
    [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState(""),
    [name, setName] = useState(""),
    [description, setDescription] = useState(""),
    [parentId, setParentId] = useState(""),
    [status, setStatus] = useState<"active" | "inactive">("active");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    try {
      setTopics(await academicApi.topics());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được danh sách chủ đề");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  const nameOf = (id: string | null) => topics.find((t) => t.id === id)?.name;
  function form(item: Topic | null) {
    setEditing(item);
    setCode(item?.code ?? "");
    setName(item?.name ?? "");
    setDescription(item?.description ?? "");
    setParentId(item?.parentTopicId ?? "");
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
    const body = {
      name: name.trim(),
      description: description.trim(),
      parentTopicId: parentId || null,
    };
    try {
      if (editing) await academicApi.updateTopic(editing.id, { ...body, status });
      else
        await academicApi.createTopic({ ...body, code: code.trim().toUpperCase() });
      setShowForm(false);
      setNotice("Đã lưu chủ đề.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được chủ đề");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <h2>Chủ đề học thuật</h2>
          <p>
            Chủ đề dùng để mô tả nội dung của môn học. Gán chủ đề cho môn ở tab
            Môn học.
          </p>
        </div>
        <Button onClick={() => form(null)} disabled={busy}>
          Thêm chủ đề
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
          <h2>{editing ? "Sửa chủ đề" : "Thêm chủ đề"}</h2>
          <label>
            Mã chủ đề
            <input
              required
              disabled={!!editing || busy}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={80}
              pattern="[A-Za-z0-9_-]+"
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
                onChange={(e) => setStatus(e.target.value as "active" | "inactive")}
                disabled={busy}
              >
                <option value="active">Hoạt động</option>
                <option value="inactive">Ngừng hoạt động</option>
              </select>
            </label>
          )}
          <p>Mã chủ đề giữ nguyên sau khi tạo.</p>
          <div className={styles.actions}>
            <Button type="submit" disabled={busy}>
              {busy ? "Đang lưu…" : "Lưu chủ đề"}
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
      {loading ? (
        <p>Đang tải…</p>
      ) : (
        <div className={styles.list}>
          {!topics.length && <p>Chưa có chủ đề.</p>}
          {topics.map((item) => (
            <article className={styles.item} key={item.id}>
              <div>
                <strong>
                  {item.code} · {item.name}
                </strong>
                <p>{item.description}</p>
                <small>
                  {item.status === "active" ? "Hoạt động" : "Ngừng hoạt động"}
                  {item.parentTopicId && nameOf(item.parentTopicId)
                    ? ` · Thuộc ${nameOf(item.parentTopicId)}`
                    : ""}
                </small>
              </div>
              <Button variant="outline" disabled={busy} onClick={() => form(item)}>
                Sửa
              </Button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
