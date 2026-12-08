"use client";
import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import markdownStyles from "@/components/shared/Markdown.module.css";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";
import { commentsApi } from "@/lib/api/comments";
import { useAuth } from "@/lib/auth/context";
import { useToast } from "@/lib/toast/context";
import { useConfirm } from "@/lib/confirm/context";
import { VotePill } from "./VotePill";
import { AuthorChip } from "./AuthorChip";
import { Button } from "@/components/ui/Button";
import type { Comment, CommentHelpful, Discussion } from "@/types";

interface Props {
  post: Discussion;
  parentId?: string;
  onChange: () => Promise<void>;
  version: number;
}
export function CommentThread({ post, parentId, onChange, version }: Props) {
  const [items, setItems] = useState<Comment[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    commentsApi
      .list(post.id, page, 20, parentId)
      .then((result) => {
        if (active) {
          setItems(result.data);
          setPages(result.meta.totalPages);
          setError("");
          setLoading(false);
        }
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [post.id, page, parentId, version]);
  return (
    <div>
      {loading && <p>Đang tải bình luận…</p>}
      {error && <p role="alert">{error}</p>}
      {items.map((item) => (
        <CommentEntry
          key={item.id}
          item={item}
          post={post}
          onChange={onChange}
          version={version}
        />
      ))}
      {pages > 1 && (
        <nav
          aria-label="Phân trang bình luận"
          style={{ display: "flex", gap: 12, marginTop: 16 }}
        >
          <Button
            variant="ghost"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Trang trước
          </Button>
          <span>
            {page}/{pages}
          </span>
          <Button
            variant="ghost"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Trang sau
          </Button>
        </nav>
      )}
    </div>
  );
}
function CommentEntry({
  item,
  post,
  onChange,
  version,
}: { item: Comment } & Omit<Props, "parentId">) {
  const { isAuthenticated } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<"reply" | "edit" | null>(null);
  const [text, setText] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const { confirm } = useConfirm();
  const helpful = item.helpful;
  // Bình luận được đánh dấu hữu ích cho phiên bản hiện tại thì viền nổi bật.
  const highlighted =
    !!helpful && (helpful.teacherCount > 0 || helpful.author?.outdated === false);
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      setMode(null);
      setText("");
      await onChange();
    } catch (e) {
      toast.error("Không thể thực hiện thao tác", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      id={`comment-${item.id}`}
      style={{
        padding: 16,
        marginTop: 12,
        border: `1px solid ${highlighted ? "var(--color-primary)" : "var(--color-border)"}`,
        borderRadius: 10,
      }}
    >
      <div style={{ display: "flex", gap: 16 }}>
        {!item.deletedAt && (
          <VotePill
            key={`${item.id}:${item.myVote}:${item.upvoteCount}:${item.downvoteCount}`}
            targetType="comment"
            targetId={item.id}
            upvoteCount={item.upvoteCount}
            downvoteCount={item.downvoteCount}
            myVote={item.myVote}
            disabled={post.canInteract === false || !item.canVote || post.status === "closed"}
          />
        )}
        <div style={{ minWidth: 0, flex: 1, overflowWrap: "anywhere" }}>
          {helpful && !item.deletedAt && <HelpfulLabels helpful={helpful} />}
          <div className={markdownStyles.markdownBody}>
            <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks]}>
              {item.content}
            </ReactMarkdown>
          </div>
          <small style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            {item.deletedAt ? (
              "Bình luận đã xóa"
            ) : (
              <AuthorChip
                author={item.author}
                isAnonymous={item.isAnonymous}
                isMine={item.isMine}
                seed={item.anonymousKey ?? item.id}
                anonymousNumber={item.anonymousNumber}
                size="xs"
              />
            )}
            <span aria-hidden="true">·</span>
            {new Date(item.createdAt).toLocaleString()}
          </small>
          <div
            style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}
          >
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded
                ? "Ẩn trao đổi"
                : `Xem trao đổi${item.replyCount === undefined ? "" : ` (${item.replyCount})`}`}
            </Button>
            {post.canInteract !== false && !item.deletedAt && post.status !== "closed" && (
              <>
                {isAuthenticated && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setMode("reply");
                      setText("");
                    }}
                  >
                    Trả lời
                  </Button>
                )}
                {item.canManage && (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        setMode("edit");
                        setText(item.content);
                      }}
                    >
                      Sửa
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={async () => {
                        if (
                          await confirm({
                            title: "Xóa bình luận này?",
                            message: "Các trao đổi bên dưới được giữ lại.",
                            confirmLabel: "Xóa",
                            danger: true,
                          })
                        )
                          void act(() => commentsApi.remove(item.id));
                      }}
                    >
                      Xóa
                    </Button>
                  </>
                )}
                {item.canMarkHelpful && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    aria-pressed={!!helpful?.markedByMe}
                    onClick={() =>
                      void act(() =>
                        helpful?.markedByMe
                          ? commentsApi.unmarkHelpful(item.id)
                          : commentsApi.markHelpful(item.id),
                      )
                    }
                  >
                    {helpful?.markedByMe
                      ? "Bỏ đánh dấu hữu ích"
                      : helpful?.movesAuthorMark
                        ? "Chuyển đánh dấu hữu ích sang bình luận này"
                        : "Đánh dấu hữu ích"}
                  </Button>
                )}
              </>
            )}
          </div>
          {mode && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  if (mode === "edit")
                    await commentsApi.update(item.id, { content: text.trim() });
                  else {
                    await commentsApi.create(post.id, {
                      content: text.trim(),
                      parentCommentId: item.id,
                      isAnonymous: anonymous,
                    });
                    setExpanded(true);
                  }
                });
              }}
            >
              <textarea
                aria-label={
                  mode === "edit" ? "Sửa bình luận" : "Nội dung trả lời"
                }
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={4}
                maxLength={20000}
                required
                style={{ width: "100%", marginTop: 12 }}
              />
              {mode === "reply" && (
                <label>
                  <input
                    type="checkbox"
                    checked={anonymous}
                    onChange={(e) => setAnonymous(e.target.checked)}
                  />{" "}
                  Ẩn danh
                </label>
              )}
              <Button size="sm" type="submit" disabled={busy || !text.trim()}>
                Lưu
              </Button>
              <Button
                size="sm"
                type="button"
                variant="ghost"
                onClick={() => setMode(null)}
              >
                Hủy
              </Button>
            </form>
          )}
        </div>
      </div>
      {expanded && (
        <CommentThread
          post={post}
          parentId={item.id}
          onChange={onChange}
          version={version}
        />
      )}
    </div>
  );
}

/**
 * Nhãn "hữu ích" của bình luận. Đây là ý kiến của người đánh dấu,
 * hệ thống không xác nhận nội dung đúng về mặt học thuật.
 */
function HelpfulLabels({ helpful }: { helpful: CommentHelpful }) {
  const labels: string[] = [];
  if (helpful.teacherCount > 0)
    labels.push(
      helpful.teacherCount > 1
        ? `${helpful.teacherCount} giảng viên đánh dấu hữu ích`
        : "Giảng viên đánh dấu hữu ích",
    );
  if (helpful.author)
    labels.push(
      helpful.author.outdated
        ? "Tác giả bài viết đánh dấu hữu ích (cho phiên bản trước)"
        : "Tác giả bài viết đánh dấu hữu ích",
    );
  if (helpful.outdatedTeacherCount > 0)
    labels.push(
      `${helpful.outdatedTeacherCount} giảng viên đánh dấu hữu ích cho phiên bản trước`,
    );
  if (!labels.length) return null;
  return (
    <p
      style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "0 0 8px" }}
      title="Đánh dấu hữu ích là ý kiến của người đánh dấu, không phải xác nhận nội dung đúng."
    >
      {labels.map((label) => (
        <strong key={label} style={{ color: "var(--color-primary)", fontSize: 13 }}>
          ✓ {label}
        </strong>
      ))}
    </p>
  );
}
