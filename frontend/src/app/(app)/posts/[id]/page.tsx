"use client";
import { ReportPost } from '@/components/academic/ReportPost';
import { useLinkSafety } from '@/components/shared/LinkSafety';
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";
import markdownStyles from "@/components/shared/Markdown.module.css";
import { discussionsApi } from "@/lib/api/discussions";
import { commentsApi } from "@/lib/api/comments";
import { useAuth } from "@/lib/auth/context";
import { useToast } from "@/lib/toast/context";
import { useConfirm } from "@/lib/confirm/context";
import { CommentThread } from "@/components/academic/CommentThread";
import { AttachmentList } from "@/components/academic/Attachments";
import { TopicChip } from "@/components/academic/TopicChip";
import { VotePill } from "@/components/academic/VotePill";
import { Button } from "@/components/ui/Button";
import { ReviewIcon } from "@/components/ui/ReviewIcon";
import { MarkdownEditor } from "@/components/shared/MarkdownEditor";
import { AuthorChip } from "@/components/academic/AuthorChip";
import type { Discussion } from "@/types";
import { EditPostForm } from "./EditPostForm";
import styles from "./post-detail.module.css";

/* ── Status helpers ─────────────────────────────────────── */
const STATUS_META: Record<
  string,
  { label: string; icon: string; cls: string; bannerCls: string; bannerText: string }
> = {
  open: {
    label: "Đang mở",
    icon: "●",
    cls: styles.statusOpen,
    bannerCls: "",
    bannerText: "",
  },
  closed: {
    label: "Đã đóng",
    icon: "✕",
    cls: styles.statusClosed,
    bannerCls: styles.statusBannerClosed,
    bannerText: "Bài viết này đã đóng, không nhận thêm bình luận.",
  },
};

/* ── Moderation notice ──────────────────────────────────── */
type ModerationNotice = {
  tone: "info" | "warning" | "danger";
  icon: "clock" | "refresh" | "block";
  title: string;
  text: string;
  /** Tác giả cần sửa bài để được duyệt lại. */
  actionable: boolean;
};

function moderationNoticeOf(post: Discussion): ModerationNotice | null {
  if (post.pendingRevision && post.isMine) {
    return post.moderationStatus === "pending"
      ? { tone: "info", icon: "clock", title: "Bản sửa đang chờ duyệt", text: "Bản đã đăng vẫn hiển thị trong lúc kiểm duyệt viên xem xét bản sửa.", actionable: false }
      : { tone: "warning", icon: "refresh", title: "Bản sửa chưa được duyệt", text: "Bạn có thể chỉnh sửa và gửi lại.", actionable: true };
  }
  if (post.visibility !== false) return null;
  if (post.moderationStatus === "hidden")
    return { tone: "danger", icon: "block", title: "Bài viết đã bị ẩn sau khi kiểm duyệt", text: "Chỉ bạn và kiểm duyệt viên có thể xem. Bạn có thể sửa và gửi lại để được duyệt.", actionable: true };
  if (post.moderationStatus === "held" && post.moderationNote)
    return { tone: "warning", icon: "refresh", title: "Bài viết cần chỉnh sửa", text: "Hãy sửa theo phản hồi của kiểm duyệt viên. Sau khi lưu, bài viết sẽ được gửi lại để duyệt.", actionable: true };
  return { tone: "info", icon: "clock", title: "Bài viết đang chờ duyệt", text: "Chỉ bạn và kiểm duyệt viên có thể xem cho đến khi bài viết được duyệt.", actionable: false };
}

const NOTICE_TONE_CLS: Record<ModerationNotice["tone"], string> = {
  info: styles.noticeInfo,
  warning: styles.noticeWarning,
  danger: styles.noticeDanger,
};

/* ── Component ──────────────────────────────────────────── */
export default function PostDetailPage() {
  const { id } = useParams<{ id: string }>();
  const confirmLinks = useLinkSafety();
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();

  const [post, setPost] = useState<Discussion | null>(null);
  const [error, setError] = useState("");
  const toast = useToast();
  const { confirm } = useConfirm();
  const [text, setText] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(false);
  // reply bar state
  const [replyOpen, setReplyOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const refresh = useCallback(async () => {
    const p = await discussionsApi.get(id);
    setPost(p);
    setVersion((v) => v + 1);
  }, [id]);

  useEffect(() => {
    let active = true;
    discussionsApi
      .get(id)
      .then((p) => {
        if (active) { setPost(p); setError(""); }
      })
      .catch((e) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [id, user?.id]);

  // Focus textarea when reply bar opens
  useEffect(() => {
    if (replyOpen) textareaRef.current?.focus();
  }, [replyOpen]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      toast.error("Thao tác thất bại", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  if (!post)
    return <p role={error ? "alert" : "status"}>{error || "Đang tải bài viết…"}</p>;

  const roomWritable = post.canInteract !== false;
  const canChangeStatus = roomWritable && (user?.role === "admin" || user?.role === "moderator");
  const statusInfo = STATUS_META[post.status] ?? STATUS_META.open;
  const canReply = isAuthenticated && roomWritable && post.status !== "closed" && post.visibility === true;
  const notice = moderationNoticeOf(post);
  const canEdit = roomWritable && post.canManage && post.status !== "closed";
  function startEditing() {
    setEditing(true);
    requestAnimationFrame(() => document.getElementById("edit-post")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <>
      <article className={styles.wrap}>
        {/* ── Header ── */}
        <header className={styles.header}>
          <div className={styles.headerMeta}>
            {/* Status badge */}
            <span className={`${styles.statusBadge} ${statusInfo.cls}`}>
              <span className={styles.statusDot} aria-hidden="true" />
              {statusInfo.label}
            </span>
            {isAuthenticated && <ReportPost key={post.id} id={post.id} version={post.contentVersion ?? 1} />}
          </div>

          <h1 className={styles.title}>{post.title}</h1>

          {post.tags.length > 0 && (
            <div className={styles.tags}>
              {post.tags.map((t) => (
                <TopicChip key={t.id} tag={t} />
              ))}
            </div>
          )}
        </header>

        {/* ── Status banner (closed only) ── */}
        {post.status !== "open" && statusInfo.bannerText && (
          <div
            className={`${styles.statusBanner} ${statusInfo.bannerCls}`}
            role="note"
            aria-label={statusInfo.bannerText}
          >
            <span className={styles.statusBannerIcon} aria-hidden="true">
              {statusInfo.icon}
            </span>
            {statusInfo.bannerText}
          </div>
        )}

        {/* ── Moderation notice ── */}
        {notice && (
          <div className={`${styles.notice} ${NOTICE_TONE_CLS[notice.tone]}`} role="status">
            <span className={styles.noticeIcon} aria-hidden="true">
              <ReviewIcon kind={notice.icon} />
            </span>
            <div className={styles.noticeBody}>
              <strong className={styles.noticeTitle}>{notice.title}</strong>
              <p className={styles.noticeText}>{notice.text}</p>
              {post.moderationNote && notice.actionable && (
                <blockquote className={styles.noticeReason}>
                  <span>Phản hồi từ kiểm duyệt viên</span>
                  {post.moderationNote}
                </blockquote>
              )}
              {notice.actionable && canEdit && !editing && (
                <Button size="sm" variant="outline" disabled={busy} onClick={startEditing}>
                  Sửa và gửi lại
                </Button>
              )}
            </div>
          </div>
        )}
        {/* ── Post body ── */}
        <div className={styles.postBody}>
          <VotePill
            key={`${post.id}:${post.myVote}:${post.upvoteCount}:${post.downvoteCount}`}
            targetType="discussion"
            targetId={post.id}
            upvoteCount={post.upvoteCount}
            downvoteCount={post.downvoteCount}
            myVote={post.myVote}
            disabled={!roomWritable || !post.canVote || post.status === "closed"}
          />

          <div className={styles.bodyContent}>
            <div className={`${styles.postText} ${markdownStyles.markdownBody}`}>
              <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]}>{post.content}</ReactMarkdown>
            </div>

            <AttachmentList media={post.media ?? []} />

            {/* Author meta */}
            <div className={styles.postMeta}>
              <AuthorChip
                author={post.author}
                isAnonymous={post.isAnonymous}
                isMine={post.isMine}
                seed={post.anonymousKey ?? post.id}
                anonymousNumber={post.anonymousNumber}
                size="xs"
              />
              <span aria-hidden="true">·</span>
              <time
                className={styles.metaTime}
                dateTime={post.createdAt}
                title={new Date(post.createdAt).toLocaleString()}
              >
                {new Date(post.createdAt).toLocaleString("vi-VN", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            </div>
          </div>
        </div>

        {/* ── Owner actions ── */}
        {roomWritable && (post.canManage || canChangeStatus) && (
          <div className={styles.formActions}>
            {post.canManage && <>
            <Button
              variant="ghost"
              disabled={busy || post.status === "closed"}
              onClick={() => setEditing(true)}
            >
              Sửa bài
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={async () => {
                if (
                  await confirm({
                    title: "Xóa bài viết này?",
                    message: "Bài viết sẽ bị xóa khỏi thảo luận.",
                    confirmLabel: "Xóa bài",
                    danger: true,
                  })
                ) {
                  setBusy(true);
                  void discussionsApi
                    .remove(post.id)
                    .then(() => router.push("/"))
                    .catch((e) => { toast.error("Không thể xóa bài viết", e.message); setBusy(false); });
                }
              }}
            >
              Xóa bài
            </Button>
            </>}
            {canChangeStatus && (
              <Button variant="outline" disabled={busy || editing} onClick={async () => {
                const closing = post.status !== "closed";
                const label = closing ? "Đóng thảo luận" : "Mở lại thảo luận";
                if (await confirm({
                  title: label,
                  message: closing ? "Bài viết vẫn xem được. Người dùng sẽ dừng gửi bình luận mới." : "Người dùng có thể tiếp tục bình luận khi bài viết và phòng cho phép.",
                  confirmLabel: label,
                })) void act(() => discussionsApi.setStatus(post.id, closing ? "closed" : "open"));
              }}>
                {post.status === "closed" ? "Mở lại thảo luận" : "Đóng thảo luận"}
              </Button>
            )}
          </div>
        )}

        {/* ── Edit form ── */}
        {editing && (
          <div id="edit-post">
          <EditPostForm
            key={`${post.id}:${post.contentVersion}`}
            post={post}
            busy={busy}
            onCancel={() => setEditing(false)}
            onSave={(payload) => {
              void act(async () => {
                if (!(await confirmLinks(`${payload.title}\n${payload.content}`))) return;
                await discussionsApi.update(id, payload);
                setEditing(false);
              });
            }}
          />
          </div>
        )}

        {/* ── Comments ── */}
        <section className={styles.answersSection}>
          <h2 className={styles.answersTitle}>Bình luận ({post.commentCount})</h2>
          <CommentThread
            key={`${post.id}:${user?.id ?? "guest"}`}
            post={{ ...post, canInteract: roomWritable }}
            onChange={refresh}
            version={version}
          />
        </section>

        {/* Closed / not-logged-in prompt */}
        {!canReply && (
          <p className={styles.signInPrompt}>
            {!roomWritable ? "Phòng thảo luận đã ngừng nhận nội dung mới. Các bài viết cũ vẫn được giữ lại." : post.status === "closed"
              ? "Bài viết đã đóng."
              : !isAuthenticated ? <a href={`/login?next=${encodeURIComponent(`/posts/${encodeURIComponent(id)}`)}`}>Đăng nhập để tham gia trao đổi</a> : "Bạn có thể bình luận sau khi bài viết được duyệt."}
          </p>
        )}

        {/* Spacer so content isn't hidden behind sticky bar */}
        {canReply && (
          <div
            className={styles.replyBarSpacer}
            data-open={String(replyOpen)}
            aria-hidden="true"
          />
        )}
      </article>

      {/* ── Sticky reply bar ── */}
      {canReply && (
        <div className={styles.replyBar} data-open={String(replyOpen)}>
          {/* Collapsed trigger row */}
          <div className={styles.replyTriggerRow}>
            <button
              className={styles.replyTriggerHint}
              type="button"
              onClick={() => setReplyOpen(true)}
              aria-expanded={replyOpen}
              aria-label="Thêm bình luận"
            >
              Thêm bình luận…
            </button>
          </div>

          {/* Expanded form */}
          {replyOpen && (
            <form
              className={styles.replyFormBody}
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  if (!(await confirmLinks(text))) return;
                  const payload = { content: text.trim(), isAnonymous: anonymous };
                  await commentsApi.create(id, payload);
                  setText("");
                  setReplyOpen(false);
                });
              }}
            >
              <MarkdownEditor
                id="comment-text"
                label="Bình luận"
                rows={5}
                maxLength={20000}
                value={text}
                onChange={setText}
                hint="Hỗ trợ Markdown: in đậm, bảng, mã nguồn…"
                required
              />
              <div className={styles.replyFormFooter}>
                <label className={styles.anonymousLabel}>
                  <input
                    type="checkbox"
                    checked={anonymous}
                    onChange={(e) => setAnonymous(e.target.checked)}
                  />
                  Ẩn danh
                </label>
                <div className={styles.replyFormActions}>
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => { setReplyOpen(false); setText(""); }}
                  >
                    Hủy
                  </Button>
                  <Button type="submit" disabled={busy || !text.trim()}>
                    Gửi
                  </Button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}
    </>
  );
}
