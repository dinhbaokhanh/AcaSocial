"use client";
import { ReportPost } from '@/components/academic/ReportPost';
import { useLinkSafety } from '@/components/shared/LinkSafety';
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import markdownStyles from "@/components/shared/Markdown.module.css";
import { discussionsApi } from "@/lib/api/discussions";
import { commentsApi } from "@/lib/api/comments";
import { answersApi } from "@/lib/api/answers";
import { useAuth } from "@/lib/auth/context";
import { useToast } from "@/lib/toast/context";
import { AnswerList } from "@/components/academic/AnswerList";
import { CommentThread } from "@/components/academic/CommentThread";
import { AttachmentList } from "@/components/academic/Attachments";
import { TopicChip } from "@/components/academic/TopicChip";
import { VotePill } from "@/components/academic/VotePill";
import { Button } from "@/components/ui/Button";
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
  solved: {
    label: "Đã giải quyết",
    icon: "✓",
    cls: styles.statusSolved,
    bannerCls: styles.statusBannerSolved,
    bannerText: "Câu hỏi này đã có câu trả lời được chấp nhận.",
  },
  closed: {
    label: "Đã đóng",
    icon: "✕",
    cls: styles.statusClosed,
    bannerCls: styles.statusBannerClosed,
    bannerText: "Bài viết này đã đóng, không nhận thêm câu trả lời.",
  },
};

/* ── Component ──────────────────────────────────────────── */
export default function PostDetailPage() {
  const { id } = useParams<{ id: string }>();
  const confirmLinks = useLinkSafety();
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();

  const [now, setNow] = useState(0);
  useEffect(() => { const tick = () => setNow(Date.now()); tick(); const timer = setInterval(tick, 1000); return () => clearInterval(timer); }, []);
  const [post, setPost] = useState<Discussion | null>(null);
  const [error, setError] = useState("");
  const toast = useToast();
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

<<<<<<< HEAD
  const roomWritable = post.canInteract !== false && (!post.roomClosesAt || new Date(post.roomClosesAt).getTime() > now);
  const isQuestion = post.postType === "question";
=======
  const roomWritable = post.canInteract !== false;
  const canChangeStatus = roomWritable && (user?.role === "admin" || user?.role === "moderator");
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
  const statusInfo = STATUS_META[post.status] ?? STATUS_META.open;
  const canReply = isAuthenticated && roomWritable && post.status !== "closed" && ['pending', 'approved'].includes(post.moderationStatus ?? '') && post.visibility === 'visible';

  return (
    <>

      {post.moderationStatus === 'hidden' && <p role="status">Bài viết đã bị ẩn sau khi kiểm duyệt. Bạn có thể sửa và gửi lại.</p>}
      <article className={styles.wrap}>
        {/* ── Header ── */}
        <header className={styles.header}>
          <div className={styles.headerMeta}>
            {/* Type badge */}
            <span className={`${styles.typeBadge} ${isQuestion ? styles.typeQ : styles.typeD}`}>
              {isQuestion ? "Câu hỏi" : "Thảo luận"}
            </span>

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

        {/* ── Status banner (solved / closed only) ── */}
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

        {(post.visibility === 'held' || post.visibility === 'hidden' || (post.isMine && post.pendingRevision)) && <div className={styles.statusBanner} role="status">
          {post.pendingRevision ? (post.moderationStatus === 'pending' ? 'Bản sửa đang chờ duyệt. Bản đã đăng vẫn hiển thị.' : 'Bản sửa chưa được chấp nhận. Bạn có thể chỉnh sửa và gửi lại.') : post.visibility === 'held' ? 'Post đang chờ duyệt. Chỉ bạn và người kiểm duyệt có thể xem.' : 'Post chưa được chấp nhận hoặc đã bị ẩn.'}
          {post.moderationNote && <p>Lý do: {post.moderationNote}</p>}
        </div>}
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
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{post.content}</ReactMarkdown>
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
              onClick={() => {
                if (window.confirm("Xóa bài viết này?")) {
                  setBusy(true);
                  void discussionsApi
                    .remove(post.id)
                    .then(() => router.push("/discussions"))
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
        )}

        {/* ── Comments / Answers ── */}
        <section className={styles.answersSection}>
          <h2 className={styles.answersTitle}>
            {isQuestion ? "Câu trả lời" : "Bình luận"}{" "}
            ({isQuestion ? (post.answerCount ?? 0) : post.commentCount})
          </h2>
          {isQuestion ? (
            <AnswerList post={{ ...post, canInteract: roomWritable }} onChange={refresh} version={version} />
          ) : (
            <CommentThread
              key={`${post.id}:${user?.id ?? "guest"}`}
              post={{ ...post, canInteract: roomWritable }}
              onChange={refresh}
              version={version}
            />
          )}
        </section>

        {/* Closed / not-logged-in prompt */}
        {!canReply && (
          <p className={styles.signInPrompt}>
            {!roomWritable ? "Room đã ngừng nhận nội dung mới. Các bài đăng cũ vẫn được giữ lại." : post.status === "closed"
              ? "Bài viết đã đóng."
<<<<<<< HEAD
              : !isAuthenticated ? <a href="/login">Đăng nhập để tham gia trao đổi</a> : "Bạn có thể trao đổi sau khi post được duyệt."}
=======
              : !isAuthenticated ? <a href={`/login?next=${encodeURIComponent(`/posts/${encodeURIComponent(id)}`)}`}>Đăng nhập để tham gia trao đổi</a> : "Bạn có thể bình luận sau khi bài viết được duyệt."}
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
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
              aria-label={isQuestion ? "Viết câu trả lời" : "Thêm bình luận"}
            >
              {isQuestion ? "Viết câu trả lời của bạn…" : "Thêm bình luận…"}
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
                  if (isQuestion) await answersApi.create(id, payload);
                  else await commentsApi.create(id, payload);
                  setText("");
                  setReplyOpen(false);
                });
              }}
            >
              <MarkdownEditor
                id="answer-text"
                label={isQuestion ? "Câu trả lời của bạn" : "Bình luận"}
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
