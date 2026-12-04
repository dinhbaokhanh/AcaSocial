"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import styles from "./AdminList.module.css";

/** Các thành phần dùng chung cho danh sách quản trị: bảng, thẻ thống kê, bộ lọc, phân trang. */

const dateFmt = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
export const formatDate = (value?: string) => (value ? dateFmt.format(new Date(value)) : "—");

const PAGE_SIZES = [10, 20, 50];

export function AdminPagination({
  total,
  page,
  pageSize,
  unit,
  onPage,
  onPageSize,
}: {
  total: number;
  page: number;
  pageSize: number;
  unit: string;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav className={styles.pagination} aria-label="Phân trang">
      <span className={styles.muted}>
        {total
          ? `Hiển thị ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} / ${total} ${unit}`
          : `0 ${unit}`}
      </span>
      <div className={styles.pager}>
        <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          ‹ Trước
        </Button>
        {Array.from({ length: pages }, (_, i) => i + 1)
          .filter((p) => p === 1 || p === pages || Math.abs(p - page) <= 1)
          .map((p, i, arr) => (
            <span key={p} className={styles.pageGroup}>
              {i > 0 && p - arr[i - 1] > 1 && <span className={styles.muted}>…</span>}
              <button
                type="button"
                className={`${styles.pageBtn} ${p === page ? styles.pageBtnActive : ""}`}
                aria-current={p === page ? "page" : undefined}
                onClick={() => onPage(p)}
              >
                {p}
              </button>
            </span>
          ))}
        <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Sau ›
        </Button>
      </div>
      <label className={styles.pageSize}>
        Mỗi trang
        <select value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))}>
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}

/** Thẻ đếm theo trạng thái; bấm để lọc nhanh. */
export function StatusSummary<S extends string>({
  counts,
  labels,
  tone,
  value,
  onChange,
}: {
  counts: Record<S, number>;
  /** Chỉ hiện thẻ cho các trạng thái có trong labels. */
  labels: Partial<Record<S, string>>;
  tone: Partial<Record<S, string>>;
  value: S | "";
  onChange: (value: S | "") => void;
}) {
  const keys = Object.keys(labels) as S[];
  const total = (Object.values(counts) as number[]).reduce((sum, n) => sum + n, 0);
  return (
    <div className={styles.summary} role="group" aria-label="Lọc nhanh theo trạng thái">
      <button
        type="button"
        className={`${styles.stat} ${value === "" ? styles.statActive : ""}`}
        onClick={() => onChange("")}
      >
        <span>Tất cả</span>
        <strong>{total}</strong>
      </button>
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          className={`${styles.stat} ${tone[k] ? styles[tone[k]] : ""} ${value === k ? styles.statActive : ""}`}
          onClick={() => onChange(value === k ? "" : k)}
        >
          <span>{labels[k]}</span>
          <strong>{counts[k]}</strong>
        </button>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------
// Danh mục học thuật (ngành, môn, chủ đề) có cùng dạng: mã, tên, mô tả, trạng thái.
// --------------------------------------------------------------------------

export type CatalogStatus = "active" | "inactive";
export const CATALOG_STATUS_LABELS: Record<CatalogStatus, string> = {
  active: "Hoạt động",
  inactive: "Ngừng hoạt động",
};
const CATALOG_TONE: Record<CatalogStatus, string> = { active: "stat_active", inactive: "stat_archived" };

export function CatalogStatusBadge({ status }: { status: CatalogStatus }) {
  return <Badge variant={status === "active" ? "verified" : "default"}>{CATALOG_STATUS_LABELS[status]}</Badge>;
}

interface CatalogRow {
  code: string | null;
  name: string;
  description: string;
  status: CatalogStatus;
  createdAt?: string;
}
type CatalogSort = "newest" | "oldest" | "code" | "name";

/** Tìm kiếm, lọc trạng thái, sắp xếp và phân trang phía client cho một danh mục. */
export function useCatalogList<T extends CatalogRow>(items: T[]) {
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState<CatalogStatus | "">(""),
    [sort, setSort] = useState<CatalogSort>("newest"),
    [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(10);
  const counts = useMemo(() => {
    const c: Record<CatalogStatus, number> = { active: 0, inactive: 0 };
    for (const item of items) c[item.status] += 1;
    return c;
  }, [items]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const time = (r: T) => (r.createdAt ? Date.parse(r.createdAt) : 0);
    return items
      .filter(
        (r) =>
          (!status || r.status === status) &&
          (!q ||
            r.name.toLowerCase().includes(q) ||
            r.code?.toLowerCase().includes(q) ||
            r.description?.toLowerCase().includes(q)),
      )
      .sort((a, b) =>
        sort === "name"
          ? a.name.localeCompare(b.name, "vi")
          : sort === "code"
            ? (a.code ?? "").localeCompare(b.code ?? "", "vi")
            : sort === "newest"
              ? time(b) - time(a)
              : time(a) - time(b),
      );
  }, [items, query, status, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  /** Đưa danh sách về trạng thái mặc định để thấy ngay mục vừa tạo. */
  const showNewest = () => {
    setQuery("");
    setStatus("");
    setSort("newest");
    setPage(1);
  };
  return {
    filtered,
    visible: filtered.slice((current - 1) * pageSize, current * pageSize),
    counts,
    showNewest,
    toolbar: (extra?: ReactNode) => (
      <>
        <StatusSummary
          counts={counts}
          labels={CATALOG_STATUS_LABELS}
          tone={CATALOG_TONE}
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        />
        <div className={styles.toolbar}>
          <label className={styles.search}>
            Tìm kiếm
            <input
              type="search"
              placeholder="Mã, tên hoặc mô tả…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          {extra}
          <label>
            Trạng thái
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as CatalogStatus | "");
                setPage(1);
              }}
            >
              <option value="">Tất cả</option>
              <option value="active">Hoạt động</option>
              <option value="inactive">Ngừng hoạt động</option>
            </select>
          </label>
          <label>
            Sắp xếp
            <select value={sort} onChange={(e) => setSort(e.target.value as CatalogSort)}>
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
          setPageSize(n);
          setPage(1);
        }}
      />
    ),
  };
}

/** Bảng với dòng "đang tải" / "trống" chuẩn. */
export function AdminTable({
  head,
  columns,
  loading,
  empty,
  children,
}: {
  head: ReactNode;
  columns: number;
  loading: boolean;
  empty: string;
  children: ReactNode[];
}) {
  const cols = columns;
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
  );
}
