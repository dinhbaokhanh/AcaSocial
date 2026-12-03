import { ValueOf } from './enum.util';

/** ModerationCase.status: mới, đang xử lý hoặc đã xử lý. */
export const CaseStatus = {
  OPEN: 'open',
  CLAIMED: 'claimed',
  RESOLVED: 'resolved',
} as const;
export type CaseStatus = ValueOf<typeof CaseStatus>;

export const ACTIVE_CASE_STATUSES: readonly CaseStatus[] = [CaseStatus.OPEN, CaseStatus.CLAIMED];

/** ModerationCase.severity */
export const Severity = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
} as const;
export type Severity = ValueOf<typeof Severity>;

/** AIModerationJob.state: chờ xử lý, đang xử lý, hoàn thành hoặc xảy ra lỗi. */
export const AiJobState = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
} as const;
export type AiJobState = ValueOf<typeof AiJobState>;

/** AIModerationJob.error_code */
export const AiJobError = {
  AI_UNAVAILABLE: 'AI_UNAVAILABLE',
  INVALID_RESULT: 'INVALID_RESULT',
  LEASE_EXHAUSTED: 'LEASE_EXHAUSTED',
  /** Nội dung đã đổi phiên bản hoặc hồ sơ đã đóng trước khi AI trả kết quả. */
  STALE: 'STALE',
} as const;
export type AiJobError = ValueOf<typeof AiJobError>;

/** Hành động AI đề xuất, lưu vào AIModerationJob.result. */
export const AiRecommendation = {
  ALLOW: 'allow',
  REVIEW: 'review',
  HIDE: 'hide',
} as const;
export type AiRecommendation = ValueOf<typeof AiRecommendation>;

/** ContentReport.status */
export const ReportStatus = {
  OPEN: 'open',
  IN_REVIEW: 'in_review',
  RESOLVED: 'resolved',
  DISMISSED: 'dismissed',
} as const;
export type ReportStatus = ValueOf<typeof ReportStatus>;

/** ModerationReview.decision: duyệt, tạm giữ, ẩn hoặc xóa nội dung. */
export const ModerationDecision = {
  ALLOW: 'allow',
  HOLD: 'hold',
  HIDE: 'hide',
  DELETE: 'delete',
} as const;
export type ModerationDecision = ValueOf<typeof ModerationDecision>;

/** ModerationAuditLog.action */
export const AuditAction = {
  CASE_OPENED: 'case.opened',
  CASE_CLAIMED: 'case.claimed',
  CASE_RESOLVED: 'case.resolved',
  REPORT_CREATED: 'report.created',
  CONTENT_REVIEWED: 'content.reviewed',
} as const;
export type AuditAction = ValueOf<typeof AuditAction>;

/** Lý do báo cáo vi phạm. ERD không có cột riêng nên lý do được ghi vào đầu ContentReport.details. */
export const ReportReason = {
  SPAM: 'spam',
  HARASSMENT: 'harassment',
  HATE: 'hate',
  THREAT: 'threat',
  PRIVACY: 'privacy',
  OTHER: 'other',
} as const;
export type ReportReason = ValueOf<typeof ReportReason>;

/** Bộ lọc của hàng đợi kiểm duyệt bài viết → các moderation_status tương ứng. */
export const ReviewQueueFilter = {
  PENDING: 'pending',
  APPROVED: 'approved',
  HIDDEN: 'hidden',
} as const;
export type ReviewQueueFilter = ValueOf<typeof ReviewQueueFilter>;
