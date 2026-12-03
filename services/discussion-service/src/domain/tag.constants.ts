import { ValueOf } from './enum.util';

/** DiscussionTagAssignment.source */
export const TagSource = {
  USER: 'user',
  AI: 'ai',
} as const;
export type TagSource = ValueOf<typeof TagSource>;

/** DiscussionTagAssignment.status: đã gắn, đang đề xuất, được chấp nhận hoặc bị từ chối. */
export const TagAssignmentStatus = {
  ASSIGNED: 'assigned',
  SUGGESTED: 'suggested',
  ACCEPTED: 'accepted',
  REJECTED: 'rejected',
} as const;
export type TagAssignmentStatus = ValueOf<typeof TagAssignmentStatus>;

/** Các lượt gắn tag đang có hiệu lực trên bài viết. */
export const ACTIVE_TAG_ASSIGNMENT_STATUSES: readonly TagAssignmentStatus[] = [
  TagAssignmentStatus.ASSIGNED,
  TagAssignmentStatus.ACCEPTED,
];
