"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useAuth } from "@/lib/auth/context";
import { useRoom } from "@/lib/rooms/context";
import { useConfirm } from "@/lib/confirm/context";
import { ApiRequestError, getSessionVersion } from "@/lib/api/client";
import {
  getModerationLabel,
  moderationApi,
  type ModerationQueue,
  type PendingContent,
  type ReviewDecision,
} from "@/lib/api/moderation";
import { mediaApi } from "@/lib/api/media";
import { externalLinks } from "@/lib/link-safety";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { ReviewIcon } from "@/components/ui/ReviewIcon";
import { AttachmentList } from "@/components/academic/Attachments";
import styles from "./moderation.module.css";

<<<<<<< HEAD
const statuses = [
  { key: "pending", label: "Chờ kiểm duyệt", icon: "clock" },
  { key: "approved", label: "Đã duyệt", icon: "check" },
  { key: "hidden", label: "Chưa chấp nhận / Ẩn", icon: "block" },
] as const;
const decisionLabels = {
  allow: "Đã duyệt",
  hold: "Yêu cầu chỉnh sửa",
  hide: "Từ chối / Ẩn",
=======
const statuses = {
  pending: { label: "Chờ duyệt", icon: "clock" },
  approved: { label: "Đã duyệt", icon: "check" },
  hidden: { label: "Đã ẩn", icon: "block" },
} as const;
const statusKeys = ["pending", "approved", "hidden"] as const;
const decisionLabels = {
  allow: "Đã duyệt",
  hold: "Yêu cầu sửa",
  hide: "Từ chối",
  delete: "Đã xóa",
};
const aiSuggestions = {
  low_risk: { label: "Rủi ro thấp", text: "Có thể duyệt sau khi kiểm tra bài." },
  review: { label: "Cần xem xét", text: "Xem kỹ nội dung trước khi quyết định." },
  review_high: {
    label: "Rủi ro cao",
    text: "Ưu tiên kiểm tra nội dung có dấu hiệu vi phạm.",
  },
};
const aiStatuses = {
  pending: "Chờ phân tích",
  processing: "Đang phân tích",
  succeeded: "Chưa có nhãn Bước 7",
  failed: "Phân tích thất bại",
};
const aiLabels = {
  CLEAN: "Không phát hiện vi phạm",
  OFFENSIVE: "Dấu hiệu xúc phạm",
  HATE: "Dấu hiệu thù ghét",
  SPAM: "Dấu hiệu thư rác",
};
const aiRuleReasons = {
  direct_insult_rule: "Phát hiện cụm từ xúc phạm trực tiếp.",
  repetition_rule: "Một cụm từ lặp lại gần như toàn bộ nội dung.",
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
};
const date = (value: string) => new Date(value).toLocaleString("vi-VN");
const queueDate = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const name = (item: PendingContent) =>
  item.isAnonymous
    ? "Thành viên ẩn danh"
    : (item.author?.fullName ?? "Thành viên");

function readQueueFilters(params: Pick<URLSearchParams, "get">) {
  const status = params.get("status");
  const page = Number(params.get("page"));
  return {
    status: status === "approved" || status === "hidden" ? status : "pending",
    room: params.get("roomId") ?? "",
    query: params.get("search")?.trim() ?? "",
    page: Number.isSafeInteger(page) && page > 0 && page <= 100000 ? page : 1,
  } as const;
}

function updateQueueUrl(changes: Record<string, string | null>, addHistory = false) {
  const url = new URL(window.location.href);
  if (url.pathname !== "/moderation") return;
  for (const [name, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  if (url.href === window.location.href) return;
  if (addHistory) window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

export default function ModerationPage() {
  return (
    <Suspense fallback={<p role="status">Đang tải trang duyệt bài viết…</p>}>
      <ModerationWorkspace />
    </Suspense>
  );
}

function ModerationWorkspace() {
  const params = useSearchParams();
  const { user, isLoading: authLoading } = useAuth();
  const { rooms, loading: roomsLoading } = useRoom();
  const { prompt } = useConfirm();
  const canDelete = user?.role === "admin" || user?.role === "moderator";
  const canReview =
    !!user && (canDelete || rooms.some((r) => r.canManage));
  const canLoad = !authLoading && !roomsLoading && canReview;
  const { status, room, query, page } = readQueueFilters(params);
  const selected = params.get("post");
  const [searchInput, setSearchInput] = useState({ query, value: query });
  if (searchInput.query !== query) setSearchInput({ query, value: query });
  const search = searchInput.query === query ? searchInput.value : query;
  const searchTerm = search.trim();
  const [result, setResult] = useState<{ key: string; queue?: ModerationQueue; error?: string }>();
  const [actionError, setActionError] = useState<{ postId: string; message: string }>();
  const [notice, setNotice] = useState("");
  const [deleteFailures, setDeleteFailures] = useState<{ id: string; title: string; message: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const requestKey = JSON.stringify([user?.id, status, room, query, page, reload]);
  const [selection, setSelection] = useState<{ key: string; posts: PendingContent[] }>({ key: requestKey, posts: [] });
  if (selection.key !== requestKey) setSelection({ key: requestKey, posts: [] });
  const current = result?.key === requestKey ? result : undefined;
  const queue = current?.queue;
  const selectedPosts = selection.key === requestKey && queue
    ? selection.posts.filter((post) => queue.data.some(({ id }) => id === post.id))
    : [];
  const loadError = current?.error;
  const loading = !current;
  const openedFromQueue = useRef<{ postId: string; url: string }>(null);
  const previousPost = useRef<string | null>(null);
  const rowToFocus = useRef<string | null>(null);
  const deleting = useRef(false);

  const load = useCallback(async (signal: AbortSignal, background = false) => {
    try {
      const queue = await moderationApi.pending(status, page, room, query, signal);
      if (signal.aborted) return;
      const lastPage = Math.max(1, queue.meta.totalPages);
      if (page > lastPage) {
        const visible = readQueueFilters(new URLSearchParams(window.location.search));
        if (visible.status === status && visible.room === room && visible.query === query && visible.page === page) {
          updateQueueUrl({ page: lastPage > 1 ? String(lastPage) : null });
        }
        return;
      }
      setResult({ key: requestKey, queue });
    } catch (e) {
      if (!background && !signal.aborted) {
        setResult({ key: requestKey, error: e instanceof Error && e.message ? e.message : "Vui lòng thử lại." });
      }
    }
  }, [status, page, room, query, requestKey, setResult]);

  useEffect(() => {
    if (busy || selected || searchTerm === query) return;
    const timer = setTimeout(() => {
      const visible = new URLSearchParams(window.location.search);
      if (!visible.has("post") && readQueueFilters(visible).query === query) {
        updateQueueUrl({ search: searchTerm, page: null });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [busy, query, searchTerm, selected]);

  useEffect(() => {
    if (!canLoad) return;
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) void load(controller.signal);
    });
    return () => controller.abort();
  }, [canLoad, load]);

  const needsAiRefresh = queue?.data.some(
    ({ aiAnalysis }) =>
      aiAnalysis?.state === "pending" || aiAnalysis?.state === "processing",
  );
  useEffect(() => {
    if (!canLoad || loading || busy || searchTerm !== query || !needsAiRefresh)
      return;
    const refresh = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refreshAi() {
      await load(refresh.signal, true);
      if (!refresh.signal.aborted) timer = setTimeout(refreshAi, 5000);
    }
    timer = setTimeout(refreshAi, 5000);
    return () => {
      refresh.abort();
      clearTimeout(timer);
    };
  }, [busy, canLoad, load, loading, needsAiRefresh, query, searchTerm]);
  const item = queue?.data.find((p) => p.id === selected);

  useEffect(() => {
    if (selected) rowToFocus.current = null;
    else if (previousPost.current) rowToFocus.current = previousPost.current;
    previousPost.current = selected;
    if (selected || loading || !rowToFocus.current) return;
    const row = document.getElementById(`review-row-${rowToFocus.current}`);
    (row ?? document.getElementById("moderation-list"))?.focus();
    rowToFocus.current = null;
  }, [loading, selected]);

  function reloadQueue() {
    setReload((value) => value + 1);
  }

  function changePage(nextPage: number) {
    updateQueueUrl({ page: nextPage > 1 ? String(nextPage) : null });
  }

  function clearFilters() {
    setSearchInput({ query, value: "" });
    updateQueueUrl({ search: null, roomId: null, page: null, post: null });
  }

  function openPost(postId: string) {
    setSearchInput({ query, value: query });
    setActionError(undefined);
    const listUrl = new URL(window.location.href);
    listUrl.searchParams.delete("post");
    openedFromQueue.current = { postId, url: listUrl.href };
    updateQueueUrl({ post: postId }, true);
  }

  function backToQueue() {
    const url = new URL(window.location.href);
    const postId = url.searchParams.get("post");
    if (!postId) return;
    url.searchParams.delete("post");
    const origin = openedFromQueue.current;
    if (origin?.postId === postId && origin.url === url.href) window.history.back();
    else updateQueueUrl({ post: null });
  }

  async function review(
    target: PendingContent,
    decision: ReviewDecision,
    note: string,
  ) {
    setBusy(true);
    setActionError(undefined);
    setDeleteFailures([]);
    setNotice("");
    try {
      await moderationApi.review(target, decision, note);
      const decisionLabel = decision === "hide" && target.moderationStatus === "approved"
        ? "Đã ẩn bài viết"
        : decisionLabels[decision];
      setNotice(`${decisionLabel}: ${target.title}`);
      if (new URLSearchParams(window.location.search).get("post") === target.id) backToQueue();
      reloadQueue();
    } catch (e) {
      setActionError({ postId: target.id, message: e instanceof Error ? e.message : "Không xử lý được bài viết. Vui lòng thử lại." });
    } finally {
      setBusy(false);
    }
  }

  function togglePost(post: PendingContent, checked: boolean) {
    setSelection(({ posts }) => ({
      key: requestKey,
      posts: checked ? [...posts, post] : posts.filter(({ id }) => id !== post.id),
    }));
  }

  async function deleteSelectedPosts() {
    if (busy || deleting.current || !canDelete || !selectedPosts.length) return;
    const targets = selectedPosts;
    const session = getSessionVersion();
    deleting.current = true;
    try {
      const note = await prompt({
        title: `Xóa ${targets.length} bài viết?`,
        message: targets.map((post) => `• ${post.title}`).join("\n"),
        label: "Lý do xóa",
        maxLength: 2000,
        confirmLabel: `Xóa ${targets.length} bài viết`,
        danger: true,
      });
      if (note === null || getSessionVersion() !== session) return;
      setBusy(true);
      setNotice("");
      setDeleteFailures([]);
      const failures = [];
      for (const target of targets) {
        if (getSessionVersion() !== session) return;
        try {
          await moderationApi.review(target, "delete", note);
        } catch (error) {
          let message = "Vui lòng thử lại.";
          if (error instanceof ApiRequestError && error.status === 409) {
            message = "Bài viết đã thay đổi. Hãy kiểm tra lại nội dung.";
          } else if (error instanceof Error && error.message) {
            message = error.message;
          }
          failures.push({ id: target.id, title: target.title, message });
        }
      }
      if (getSessionVersion() !== session) return;
      const deleted = targets.length - failures.length;
      if (deleted > 0) setNotice(`Đã xóa ${deleted} bài viết.`);
      setDeleteFailures(failures);
      reloadQueue();
    } finally {
      deleting.current = false;
      setBusy(false);
    }
  }
  if (authLoading || roomsLoading)
    return <p role="status">Đang tải quyền kiểm duyệt…</p>;
  if (!canReview)
    return (
      <div className={styles.empty}>
        <ReviewIcon />
        <h1>Kiểm duyệt nội dung</h1>
        <p>
          Bạn cần quyền quản lý room hoặc quyền kiểm duyệt để sử dụng trang này.
        </p>
      </div>
    );
  return (
    <section className={[styles.page, selected && styles.detailPage].filter(Boolean).join(" ")}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>
            <ReviewIcon /> Không gian quản lý
          </span>
          <h1>Kiểm duyệt nội dung</h1>
          <p className={styles.muted}>
            Xem xét post, kiểm tra tệp và giữ các cuộc trao đổi hữu ích.
          </p>
        </div>
        <div className={styles.actions}>
<<<<<<< HEAD
          <Link href="/moderation/cases">Hồ sơ báo cáo và phân tích AI</Link>
          <Link href="/moderation/rooms">
            <Button variant="outline">Cấu hình room</Button>
          </Link>
=======
          <Link href="/moderation/rooms" className={styles.headerLink}>Cấu hình phòng thảo luận</Link>
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
          <Button
            variant="ghost"
            disabled={busy || loading}
            onClick={reloadQueue}
          >
            <ReviewIcon kind="refresh" /> Tải lại
          </Button>
        </div>
      </header>
      <div className={styles.stats}>
        {statusKeys.map((key) => (
          <button
            type="button"
            key={key}
            className={`${styles.stat} ${styles[key] ?? ""}`}
            aria-pressed={status === key}
            disabled={busy}
            onClick={() => updateQueueUrl({ status: key === "pending" ? null : key, page: null, post: null })}
          >
            <span className={styles.statIcon}>
              <ReviewIcon kind={statuses[key].icon} />
            </span>
            <span>
              <strong>{queue?.counts[key] ?? "—"}</strong>
              <small>{statuses[key].label}</small>
            </span>
          </button>
        ))}
      </div>
      <div className={styles.filters}>
        <label>
          Tìm post hoặc mã tác giả
          <input
            type="search"
            value={search}
            onChange={(e) => setSearchInput({ query, value: e.target.value })}
            placeholder="Nhập tiêu đề hoặc mã tác giả…"
            disabled={busy}
          />
        </label>
        <label>
          Phòng thảo luận
          <select
            value={room}
            disabled={busy}
            onChange={(e) => updateQueueUrl({ roomId: e.target.value, page: null, post: null })}
          >
            <option value="">Tất cả room được quản lý</option>
            {rooms
              .filter((r) => r.canManage)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      {notice && (
        <div className={styles.notice} role="status">
          {notice}
        </div>
      )}
<<<<<<< HEAD
      <div
        className={styles.workspace}
        data-selected={!!item}
        aria-busy={loading}
      >
        <div className={styles.queue}>
          <div className={styles.queueHead}>
            <strong>{statuses.find((s) => s.key === status)?.label}</strong>
            <span>{queue?.meta.totalItems ?? 0} post</span>
          </div>
          {loading ? (
            <div className={styles.empty} role="status">
              <ReviewIcon kind="clock" />
              <p>Đang tải hàng chờ…</p>
            </div>
          ) : !queue?.data.length ? (
            <div className={styles.empty}>
              <ReviewIcon kind="check" />
              <h2>Không có post</h2>
              <p className={styles.muted}>
                Không có nội dung phù hợp với bộ lọc hiện tại.
              </p>
            </div>
          ) : (
            <div className={styles.cards}>
              {queue.data.map((post) => (
                <button
                  key={post.id}
                  disabled={busy}
                  className={styles.card}
                  aria-pressed={selected === post.id}
                  onClick={() => setSelected(post.id)}
                >
                  <div className={styles.row}>
                    <Avatar
                      alt={name(post)}
                      src={post.author?.avatarUrl}
                      size="sm"
                    />
                    <div>
                      <strong>{name(post)}</strong>
                      <small>{date(post.createdAt)}</small>
                    </div>
                  </div>
                  <h3>{post.title}</h3>
                  <p className={styles.excerpt}>{post.content}</p>
                  <div className={styles.tags}>
                    <span className={styles.badge}>{post.roomName}</span>
                    {post.media.length > 0 && (
                      <span className={styles.badge}>
                        <ReviewIcon kind="file" /> {post.media.length}
                      </span>
                    )}
                    <span
                      className={`${styles.badge} ${post.visibility === "held" ? styles.warning : ""}`}
                    >
                      {post.isRevision
                        ? "Bản sửa"
                        : post.visibility === "held"
                          ? "Chờ xuất bản"
                          : post.visibility === "visible"
                            ? "Đang hiển thị"
                            : "Đã ẩn"}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
          <div className={styles.pagination}>
            <Button
              variant="ghost"
              disabled={page <= 1 || loading || busy}
              onClick={() => setPage((p) => p - 1)}
            >
              ← Trước
            </Button>
            <span>
              {page} / {Math.max(1, queue?.meta.totalPages ?? 1)}
            </span>
            <Button
              variant="ghost"
              disabled={
                page >= (queue?.meta.totalPages ?? 1) || loading || busy
              }
              onClick={() => setPage((p) => p + 1)}
            >
              Sau →
            </Button>
          </div>
=======
      {deleteFailures.length > 0 && (
        <div className={styles.alert} role="alert">
          <strong>Chưa xóa được {deleteFailures.length} bài viết</strong>
          <ul>
            {deleteFailures.map(({ id, title, message }) => (
              <li key={id}><strong>{title}</strong> · {message}</li>
            ))}
          </ul>
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
        </div>
      )}
      <div className={styles.workspace} aria-busy={loading}>
        {loading ? (
          <section className={styles.surfaceState} role="status">
            <ReviewIcon kind="clock" />
            <p>{selected ? "Đang tải bài viết…" : "Đang tải hàng chờ…"}</p>
          </section>
        ) : loadError ? (
          <section id="moderation-list" tabIndex={-1} className={styles.surfaceState} aria-labelledby="moderation-load-error">
            <div role="alert">
              <h2 id="moderation-load-error">Không tải được danh sách</h2>
              <p className={styles.muted}>{loadError}</p>
            </div>
            <div className={styles.stateActions}>
              <Button type="button" onClick={reloadQueue}>Thử lại</Button>
              {selected && <Button type="button" variant="ghost" onClick={backToQueue}>Quay lại danh sách duyệt</Button>}
              {!selected && (query || room) && <Button type="button" variant="ghost" onClick={clearFilters}>Xóa bộ lọc</Button>}
            </div>
          </section>
        ) : item ? (
          <ReviewDetail
            key={`${item.id}:${item.contentVersion}:${item.updatedAt}`}
            item={item}
            busy={busy}
            onReview={review}
            actionError={actionError?.postId === item.id ? actionError.message : undefined}
            onBack={backToQueue}
          />
        ) : selected ? (
          <section className={styles.surfaceState} aria-labelledby="moderation-post-unavailable">
            <div role="status">
              <h2 id="moderation-post-unavailable">Bài viết không còn trong danh sách này</h2>
              <p className={styles.muted}>Bài có thể đã được xử lý hoặc không còn khớp với bộ lọc.</p>
            </div>
            <Button type="button" variant="outline" onClick={backToQueue}>Quay lại danh sách duyệt</Button>
          </section>
        ) : (
<<<<<<< HEAD
          <div className={`${styles.detail} ${styles.empty}`}>
            <ReviewIcon />
            <h2>Chọn một post để xem xét</h2>
            <p className={styles.muted}>
              Nội dung, liên kết, file đính kèm và lịch sử xử lý sẽ hiển thị tại
              đây.
            </p>
          </div>
=======
          <section
            id="moderation-list"
            tabIndex={-1}
            className={styles.queue}
            aria-label="Danh sách bài viết kiểm duyệt"
          >
            {canDelete && selectedPosts.length > 0 && (
              <div className={styles.selectionBar}>
                <span role="status">Đã chọn {selectedPosts.length} bài viết</span>
                <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void deleteSelectedPosts()}>
                  Xóa các bài đã chọn
                </Button>
              </div>
            )}
            <div className={`${styles.queueHeading} ${canDelete ? styles.queueEntry : ""}`}>
              {canDelete && <span className={styles.selectionHeading}>Chọn</span>}
              <div className={styles.queueHead}>
                <span>Đánh giá AI</span>
                <span>
                  <strong>{statuses[status].label}</strong>
                  {" · "}
                  {queue?.meta.totalItems ?? 0} bài viết
                </span>
                <span className={styles.queueDateHeading}>Ngày đăng</span>
              </div>
            </div>
            {!queue?.data.length ? (
              <div className={styles.empty}>
                <ReviewIcon kind="check" />
                <h2>Không có bài viết</h2>
                {query || room ? (
                  <>
                    <p className={styles.muted}>Không có bài viết phù hợp với bộ lọc hiện tại.</p>
                    <Button type="button" variant="outline" onClick={clearFilters}>Xóa bộ lọc</Button>
                  </>
                ) : <p className={styles.muted}>Chưa có bài viết ở trạng thái này.</p>}
              </div>
            ) : (
              <ul className={styles.queueList} role="list">
                {queue.data.map((post) => (
                  <li key={post.id} className={canDelete ? styles.queueEntry : undefined}>
                    {canDelete && (
                      <label className={styles.selectionControl}>
                        <input
                          type="checkbox"
                          aria-label={`Chọn bài viết ${post.title}`}
                          checked={selectedPosts.some(({ id }) => id === post.id)}
                          disabled={busy}
                          onChange={(event) => togglePost(post, event.target.checked)}
                        />
                      </label>
                    )}
                    <button
                      id={`review-row-${post.id}`}
                      type="button"
                      disabled={busy}
                      className={styles.queueRow}
                      onClick={() => openPost(post.id)}
                    >
                      <AiLabel analysis={post.aiAnalysis} />
                      <span className={styles.queuePost}>
                        <span className={styles.queueText}>
                          <strong>{post.title}</strong>
                          <span className={styles.excerpt} aria-hidden="true">{post.content}</span>
                        </span>
                        <span className={styles.queueRoom}>{post.roomName}</span>
                      </span>
                      <time className={styles.queueDate} dateTime={post.createdAt}>
                        {queueDate.format(new Date(post.createdAt))}
                      </time>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className={styles.pagination}>
              <Button
                variant="ghost"
                disabled={page <= 1 || busy}
                onClick={() => changePage(page - 1)}
              >
                ← Trước
              </Button>
              <span>
                {page} / {Math.max(1, queue?.meta.totalPages ?? 1)}
              </span>
              <Button
                variant="ghost"
                disabled={
                  page >= (queue?.meta.totalPages ?? 1) || busy
                }
                onClick={() => changePage(page + 1)}
              >
                Sau →
              </Button>
            </div>
          </section>
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
        )}
      </div>
    </section>
  );
}

function AiLabel({ analysis }: { analysis: PendingContent["aiAnalysis"] }) {
  const result = analysis?.state === "succeeded" ? analysis.step7 : null;
  const verdict = result ? getModerationLabel(result) ?? undefined : undefined;
  const needsReview = !!result && !verdict;
  const icon = !verdict ? "clock" : verdict === "CLEAN" ? "check" : "block";
  const pendingLabel = analysis ? aiStatuses[analysis.state] : "Chưa có kết quả";
  const label = needsReview && result ? aiSuggestions[result.route].label : verdict === "CLEAN"
    ? "Hợp lệ"
    : verdict ? "Cảnh báo" : pendingLabel;
  return (
    <span
      className={styles.queueVerdict}
      data-verdict={verdict}
      data-state={needsReview ? "review" : analysis?.state}
      title={verdict ? aiLabels[verdict] : result ? aiSuggestions[result.route].label : undefined}
    >
      <ReviewIcon kind={icon} />
      {label}
    </span>
  );
}

function AiSuggestion({
  analysis,
}: {
  analysis: PendingContent["aiAnalysis"];
}) {
  const result = analysis?.state === "succeeded" ? analysis.step7 : null;
  const suggestion = result && aiSuggestions[result.route];
  const verdict = result && getModerationLabel(result);
  const ruleReason = result?.label_source ? aiRuleReasons[result.label_source] : null;

  return (
    <section className={styles.aiSuggestion} aria-label="Đề xuất AI" aria-live="polite">
      <div className={styles.aiHeading}>
        <h3 className={styles.row}>
          <ReviewIcon /> Đề xuất AI
        </h3>
        {result && suggestion && (
          <span className={styles.badge} data-risk={result.route}>
            {suggestion.label}
          </span>
        )}
      </div>
      {result && suggestion ? (
        <>
          <p>{suggestion.text}</p>
          {verdict && (
            <p className={styles.muted}>
              {ruleReason ? "Nhãn theo quy tắc" : "Nhãn dự đoán"}{" "}
              <strong>{verdict}</strong> · {aiLabels[verdict]}
            </p>
          )}
          {ruleReason && <p className={styles.muted}>{ruleReason}</p>}
          <p className={styles.muted}>
            Điểm rủi ro của mô hình{" "}
            <strong>
              {result.violation_score.toLocaleString("vi-VN", {
                style: "percent",
                maximumFractionDigits: 1,
              })}
            </strong>
          </p>
        </>
      ) : (
        <p className={styles.muted}>
          {analysis ? aiStatuses[analysis.state] : "Chưa có kết quả phân tích."}
        </p>
      )}
    </section>
  );
}

function ReviewDetail({
  item,
  busy,
  actionError,
  onReview,
  onBack,
}: {
  item: PendingContent;
  busy: boolean;
  actionError?: string;
  onReview: (
    item: PendingContent,
    decision: ReviewDecision,
    note: string,
  ) => Promise<void>;
  onBack: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const actionsHeading = useRef<HTMLHeadingElement>(null);
  const [note, setNote] = useState("");
  const [validation, setValidation] = useState("");
  const [filesSafe, setFilesSafe] = useState(item.media.length === 0);
  const [checking, setChecking] = useState(item.media.length > 0);
  const [retry, setRetry] = useState(0);
  const canAct = item.moderationStatus !== "hidden";
  const links = externalLinks(
    item.content,
    typeof window === "undefined" ? "http://localhost" : window.location.origin,
  );
  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all(item.media.map((m) => mediaApi.get(m.mediaId)))
      .then((files) => {
        if (active) setFilesSafe(files.every((f) => f.scanStatus === "clean"));
      })
      .catch(() => {
        if (active) setFilesSafe(false);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [item.media, retry]);
  function decide(decision: ReviewDecision) {
    if (decision !== "allow" && !note.trim()) {
      setValidation("Hãy nhập lý do trước khi gửi quyết định.");
      document.getElementById("review-note")?.focus();
      return;
    }
    setValidation("");
    void onReview(item, decision, note);
  }
  return (
    <article className={styles.detail}>
      <div className={styles.detailHead}>
        <div className={styles.detailNav}>
          <Button type="button" variant="ghost" onClick={onBack} disabled={busy}>
            ← Quay lại danh sách duyệt
          </Button>
          {canAct && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                actionsHeading.current?.scrollIntoView({ block: "start" });
                actionsHeading.current?.focus({ preventScroll: true });
              }}
            >
              Đến phần xử lý ↓
            </Button>
          )}
        </div>
        <div className={styles.tags}>
          <span className={styles.badge}>{item.roomName}</span>
<<<<<<< HEAD
          <span className={`${styles.badge} ${styles.warning}`}>
            {item.isRevision
              ? "Kiểm tra bản sửa"
              : item.visibility === "held"
                ? "Chờ xuất bản"
                : "Kiểm duyệt post"}
=======
          <span className={styles.badge} data-moderation-status={item.moderationStatus}>
            {statuses[item.moderationStatus].label}
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
          </span>
          {item.isRevision && <span className={styles.badge}>Bản chỉnh sửa</span>}
        </div>
      </div>
      <div className={styles.preview}>
        <div className={styles.row}>
          <Avatar alt={name(item)} src={item.author?.avatarUrl} />
          <div>
            <strong>{name(item)}</strong>
            <small>
              {date(item.createdAt)} · Phiên bản {item.contentVersion}
            </small>
          </div>
        </div>
        <h2 ref={heading} tabIndex={-1}>
          {item.title}
        </h2>
        <div className={styles.markdown}>
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              img: ({ alt, src }) =>
                typeof src === "string" ? (
                  <a href={src} target="_blank" rel="noopener noreferrer">
                    Ảnh ngoài: {alt || "Xem nguồn ảnh"} ↗
                  </a>
                ) : null,
            }}
          >
            {item.content}
          </ReactMarkdown>
        </div>
        <AttachmentList media={item.media} />
        <div className={styles.checks}>
          <strong className={styles.row}>
            <ReviewIcon /> Kiểm tra trước khi duyệt
          </strong>
          <p className={styles.row}>
            <ReviewIcon kind="file" />{" "}
            {checking
              ? "Đang kiểm tra kết quả quét file…"
              : filesSafe
                ? item.media.length
                  ? `${item.media.length} file: không phát hiện mối đe dọa`
                  : "Không có file đính kèm"
                : "Có file chưa được xác minh. Chưa thể duyệt post."}
          </p>
          {!checking && !filesSafe && (
            <Button
              variant="outline"
              onClick={() => {
                setChecking(true);
                setRetry((r) => r + 1);
              }}
            >
              Kiểm tra lại
            </Button>
          )}
          <p className={styles.row}>
            <ReviewIcon kind="link" />{" "}
            {links.length
              ? `${links.length} liên kết bên ngoài — cần kiểm tra đích đến`
              : "Không phát hiện liên kết bên ngoài"}
          </p>
          {links.map((link) => (
            <a key={link} href={link} target="_blank" rel="noopener noreferrer">
              {new URL(link).hostname} ↗
            </a>
          ))}
          {item.isRevision && (
            <p>Bản đã đăng vẫn hiển thị. Quyết định này áp dụng cho bản sửa.</p>
          )}
        </div>
        <AiSuggestion analysis={item.aiAnalysis} />
      </div>
      {canAct && (
        <section className={styles.reviewForm} aria-labelledby="moderation-review-actions">
          <h3 ref={actionsHeading} id="moderation-review-actions" tabIndex={-1}>Xử lý bài viết</h3>
          <Textarea
            id="review-note"
            label="Phản hồi cho người gửi"
            hint={item.moderationStatus === "approved" ? "Bắt buộc khi ẩn bài viết." : "Bắt buộc khi yêu cầu sửa hoặc từ chối bài viết."}
            error={validation}
            rows={3}
            maxLength={2000}
            value={note}
            disabled={busy}
            onChange={(e) => {
              setNote(e.target.value);
              if (validation) setValidation("");
            }}
          />
          {actionError && <p role="alert" className={styles.alert}>{actionError}</p>}
          <div className={styles.actions}>
            <Button
              variant="ghost"
              className={styles.danger}
              disabled={busy}
              onClick={() => decide("hide")}
            >
              {item.moderationStatus === "approved" ? "Ẩn post" : "Từ chối"}
            </Button>
            {item.moderationStatus === "pending" && (
              <>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => decide("hold")}
                >
                  Yêu cầu sửa
                </Button>
                <Button
                  disabled={busy || checking || !filesSafe}
                  onClick={() => decide("allow")}
                >
                  <ReviewIcon kind="check" /> Duyệt post
                </Button>
              </>
            )}
          </div>
        </section>
      )}
      <details
        className={styles.history}
        open={item.moderationStatus !== "pending"}
      >
        <summary>Lịch sử xử lý ({item.reviews.length})</summary>
        {item.reviews.length ? (
          <ol>
            {item.reviews.map((review) => (
              <li key={review.id}>
                <strong>{decisionLabels[review.decision]}</strong> ·{" "}
                {date(review.createdAt)} · Phiên bản {review.contentVersion}
                <p>{review.note || "Không có ghi chú"}</p>
                <span>Người xử lý: {review.reviewerId}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.muted}>Post chưa có quyết định kiểm duyệt.</p>
        )}
      </details>
    </article>
  );
}
