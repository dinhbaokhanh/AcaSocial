// ==========================================================================
// AcaSocial — Shared TypeScript Types
// Mirrors backend data models exactly.
// ==========================================================================

// --------------------------------------------------------------------------
// Enums
// --------------------------------------------------------------------------

export type Role = "student" | "teacher" | "moderator" | "admin";
export type Privacy = "public" | "private";
export type PostStatus = "open" | "closed";
export type VoteType = "upvote" | "downvote";
export type TargetType = "discussion" | "comment";
export type SortBy = "newest" | "oldest" | "most_votes" | "most_comments";
export type RoomType = "major" | "course" | "event" | "forum";
export type CreatingPolicy = "anyone" | "staff_only";
export type ReviewPolicy = "direct" | "approval";
export type RoomStatus = "draft" | "active" | "read_only" | "archived";
/** Trạng thái kiểm duyệt bài viết; pending/approved hiển thị công khai, held/hidden thì ẩn. */
export type ModerationStatus = "pending" | "approved" | "held" | "hidden";

// --------------------------------------------------------------------------
// User
// --------------------------------------------------------------------------

export interface User {
  id: string;
  username: string | null;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  privacy: Privacy;
  isVerified: boolean;
  role: Role;
  dateOfBirth: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// Lightweight user reference (populated by frontend when joining author data)
export interface UserRef {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  role: Role;
}

// --------------------------------------------------------------------------
// Tag
// --------------------------------------------------------------------------

export interface Tag {
  id: string;
  name: string;
  description: string | null;
  usageCount: number;
  createdAt: string;
}

export interface RoomAcademicBinding {
  discussionRoomId: string;
  majorId: string;
  majorCourseId: string | null;
}

export interface Room {
  id: string;
  name: string;
  description: string;
  roomType: RoomType;
  parentDiscussionRoomId: string | null;
  status: RoomStatus;
  startAt: string | null;
  endAt: string | null;
  /** Lấy từ DiscussionRoomConfig. */
  creatingPolicy: CreatingPolicy;
  reviewPolicy: ReviewPolicy;
  effectivePostPermission?: 'direct' | 'approval' | 'blocked';
  canManage?: boolean;
  canConfigurePolicy?: boolean;
  academicBinding: RoomAcademicBinding | null;
  /** Số bài đang hiển thị trong room. */
  postCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

// --------------------------------------------------------------------------
// Discussion (Post)
// --------------------------------------------------------------------------

export interface Discussion {
  canInteract?: boolean;
  /** Có bản sửa đang chờ duyệt. */
  pendingRevision?: boolean;
  /** Nội dung bản sửa chờ duyệt; chỉ trả cho tác giả và kiểm duyệt viên. */
  pendingDraft?: { contentVersion: number; title: string; content: string; tagIds: string[] } | null;
  moderationNote?: string | null;
  isMine?: boolean;
  canManage?: boolean;
  canVote?: boolean;
  media?: { id: string; mediaId: string; sortOrder: number }[];
  id: string;
  title: string;
  content: string;
  status: PostStatus;
  authorId: string | null;
  isAnonymous: boolean;
  // Stable per (author, post) when anonymous, used to pick a nickname
  anonymousKey?: string;
  // Suffix 1–99, unique among the first 99 anonymous people in a post
  anonymousNumber?: number;
  upvoteCount: number;
  downvoteCount: number;
  commentCount: number;
  viewCount: number;
  discussionRoomId?: string;
  contentVersion?: number;
  moderationStatus?: ModerationStatus;
  /** true khi bài đang hiển thị công khai (suy ra từ moderationStatus). */
  visibility?: boolean;
  commentsLockReason?: string | null;
  tags: Tag[];
  createdAt: string;
  updatedAt: string;
  // Joined author info (populated by frontend)
  author?: UserRef;
  // Current user's vote (populated when authenticated)
  myVote?: VoteType | null;
}

// --------------------------------------------------------------------------
// Comment
// --------------------------------------------------------------------------

/**
 * Trạng thái "đánh dấu hữu ích" của bình luận. Đây là ý kiến của người đánh dấu,
 * hệ thống không xác nhận nội dung đúng về mặt học thuật.
 */
export interface CommentHelpful {
  /** Tác giả bài viết đã đánh dấu; outdated = đánh dấu cho phiên bản trước khi bình luận bị sửa. */
  author: { outdated: boolean } | null;
  /** Số giảng viên đánh dấu phiên bản hiện tại. */
  teacherCount: number;
  /** Số giảng viên đánh dấu phiên bản trước. */
  outdatedTeacherCount: number;
  markedByMe: boolean;
}

export interface Comment {
  isMine?: boolean;
  canManage?: boolean;
  canVote?: boolean;
  canInteract?: boolean;
  /** Người dùng hiện tại (tác giả bài viết hoặc giảng viên) được đánh dấu bình luận này là hữu ích. */
  canMarkHelpful?: boolean;
  helpful?: CommentHelpful;
  contentVersion?: number;
  replyCount?: number;
  kind?: "comment" | "reply";
  deletedAt?: string | null;
  id: string;
  discussionId: string;
  authorId: string | null;
  content: string;
  parentCommentId: string | null;
  isAnonymous: boolean;
  // Stable per (author, post) when anonymous, used to pick a nickname
  anonymousKey?: string;
  // Suffix 1–99, unique among the first 99 anonymous people in a post
  anonymousNumber?: number;
  upvoteCount: number;
  downvoteCount: number;
  replies?: Comment[];
  createdAt: string;
  updatedAt: string;
  // Joined author info (populated by frontend)
  author?: UserRef;
  // Current user's vote on this comment
  myVote?: VoteType | null;
}

// --------------------------------------------------------------------------
// Vote
// --------------------------------------------------------------------------

export interface Vote {
  id: string;
  userId: string;
  targetType: TargetType;
  targetId: string;
  voteType: VoteType;
  createdAt: string;
}

// --------------------------------------------------------------------------
// API Request / Response shapes
// --------------------------------------------------------------------------

export interface PaginatedResponse<T> {
  meta: { page: number; limit: number; totalItems: number; totalPages: number };
  data: T[];
}

export interface ApiError {
  statusCode: number;
  message: string | string[];
  error?: string;
}

// --------------------------------------------------------------------------
// Auth
// --------------------------------------------------------------------------

export interface LoginRequest {
  identifier: string;
  password: string;
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
  dateOfBirth?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface OtpRequest {
  email: string;
  otp: string;
  username: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  email: string;
  otp: string;
  newPassword: string;
}

// --------------------------------------------------------------------------
// Discussion filter / query params
// --------------------------------------------------------------------------

export interface DiscussionFilterParams {
  discussionRoomId?: string;
  status?: PostStatus | "";
  tagIds?: string[];
  authorId?: string;
  sort?: SortBy;
  search?: string;
  page?: number;
  limit?: number;
}

// --------------------------------------------------------------------------
// Create / Update payloads
// --------------------------------------------------------------------------

export interface CreateDiscussionPayload {
  discussionRoomId: string;
  majorCourseId?: string;
  title: string;
  content: string;
  tagIds?: string[];
  /** Tag người dùng chọn từ gợi ý AI (lưu nguồn ai + topic). */
  aiTags?: { tagId: string; topicId: string }[];
  mediaIds?: string[];
  isAnonymous?: boolean;
}

export interface MajorCourse {
  id: string;
  majorId: string;
  courseId: string;
  course: { id: string; code: string | null; name: string };
  courseType: 'required' | 'elective';
  recommendedSemester: number | null;
}

export interface TagSuggestion {
  tag: Tag;
  topicId: string;
  score: number;
  source: 'embedding' | 'keyword';
}

export interface TagSuggestionResponse {
  available: boolean;
  model: string | null;
  /** ok: có gợi ý; low_confidence: nội dung chưa đủ rõ (vd. gõ linh tinh); off_topic: không thuộc môn chuyên ngành. */
  status: 'ok' | 'low_confidence' | 'off_topic' | null;
  /** Gợi ý chính. */
  tags: TagSuggestion[];
  /** Vài tag sát nút tag chính; rỗng khi không có gợi ý chính. */
  related: TagSuggestion[];
}

export interface UpdateDiscussionPayload {
  expectedVersion?: number;
  mediaIds?: string[];
  isAnonymous?: boolean;
  title?: string;
  content?: string;
  tagIds?: string[];
}

export interface CreateCommentPayload {
  content: string;
  parentCommentId?: string;
  isAnonymous?: boolean;
}

export interface CastVotePayload {
  voteType: VoteType;
}

// --------------------------------------------------------------------------
// Profile update payloads
// --------------------------------------------------------------------------

export interface UpdateProfilePayload {
  fullName?: string;
  dateOfBirth?: string;
}

export interface UpdateAvatarPayload {
  avatarUrl: string;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface UpdatePrivacyPayload {
  privacy: Privacy;
}

export interface RequestChangeEmailPayload {
  newEmail: string;
}

export interface ConfirmChangeEmailPayload {
  otp: string;
}

export interface DeleteAccountPayload {
  password: string;
}
