import { ValueOf, isOneOf } from './enum.util';

/** Discussion.status */
export const PostStatus = {
  OPEN: 'open',
  CLOSED: 'closed',
} as const;
export type PostStatus = ValueOf<typeof PostStatus>;

/**
 * Discussion.moderation_status: hiển thị (đã duyệt), chờ duyệt, tạm giữ hoặc ẩn.
 * - PENDING: đang chờ kiểm duyệt nhưng vẫn hiển thị (phòng đăng trực tiếp).
 * - HELD: tạm giữ, chỉ tác giả và kiểm duyệt viên xem được (phòng cần duyệt hoặc bị kiểm duyệt viên giữ lại).
 */
export const ModerationStatus = {
  PENDING: 'pending',
  APPROVED: 'approved',
  HELD: 'held',
  HIDDEN: 'hidden',
} as const;
export type ModerationStatus = ValueOf<typeof ModerationStatus>;

/** Trạng thái kiểm duyệt mà bài viết vẫn được hiển thị công khai. */
export const PUBLIC_MODERATION_STATUSES: readonly ModerationStatus[] = [
  ModerationStatus.PENDING,
  ModerationStatus.APPROVED,
];

/** Trạng thái còn chờ kiểm duyệt viên xử lý. */
export const AWAITING_REVIEW_STATUSES: readonly ModerationStatus[] = [
  ModerationStatus.PENDING,
  ModerationStatus.HELD,
];

/** Discussion.visibility (bool) luôn được suy ra từ moderation_status. */
export function visibilityOf(status: ModerationStatus): boolean {
  return isOneOf(PUBLIC_MODERATION_STATUSES, status);
}

/** DiscussionRevision.revision_type */
export const RevisionType = {
  /** Phiên bản đã hiển thị. */
  PUBLISHED: 'published',
  /** Phiên bản chỉnh sửa đang chờ duyệt. */
  PENDING: 'pending',
  /** Phiên bản chỉnh sửa bị kiểm duyệt viên từ chối. */
  REJECTED: 'rejected',
  /** Phiên bản chờ duyệt bị thay bằng một bản sửa mới hơn. */
  SUPERSEDED: 'superseded',
} as const;
export type RevisionType = ValueOf<typeof RevisionType>;

/** DiscussionVote.vote_type, CommentVote.vote_type */
export const VoteType = {
  UPVOTE: 'upvote',
  DOWNVOTE: 'downvote',
} as const;
export type VoteType = ValueOf<typeof VoteType>;

/** Loại nội dung (dùng trong API, sự kiện outbox và hiển thị; không còn là cột DB). */
export const ContentKind = {
  DISCUSSION: 'discussion',
  COMMENT: 'comment',
} as const;
export type ContentKind = ValueOf<typeof ContentKind>;

/** CommentHelpfulMark.marker_role */
export const HelpfulMarkerRole = {
  AUTHOR: 'author',
  TEACHER: 'teacher',
} as const;
export type HelpfulMarkerRole = ValueOf<typeof HelpfulMarkerRole>;

export const DiscussionSort = {
  NEWEST: 'newest',
  OLDEST: 'oldest',
  MOST_VOTES: 'most_votes',
  MOST_COMMENTS: 'most_comments',
} as const;
export type DiscussionSort = ValueOf<typeof DiscussionSort>;

export const CommentSort = {
  NEWEST: 'newest',
  OLDEST: 'oldest',
  MOST_VOTES: 'most_votes',
} as const;
export type CommentSort = ValueOf<typeof CommentSort>;
