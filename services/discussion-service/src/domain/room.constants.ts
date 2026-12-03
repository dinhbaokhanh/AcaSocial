import { ValueOf } from './enum.util';

/** DiscussionRoom.room_type */
export const RoomType = {
  MAJOR: 'major',
  COURSE: 'course',
  EVENT: 'event',
  FORUM: 'forum',
} as const;
export type RoomType = ValueOf<typeof RoomType>;

/** Phòng học thuật: bắt buộc có RoomAcademicBinding và bài viết phải gắn tag. */
export const ACADEMIC_ROOM_TYPES: readonly RoomType[] = [RoomType.MAJOR, RoomType.COURSE];

/** DiscussionRoom.status */
export const RoomStatus = {
  DRAFT: 'draft',
  ACTIVE: 'active',
  READ_ONLY: 'read_only',
  ARCHIVED: 'archived',
} as const;
export type RoomStatus = ValueOf<typeof RoomStatus>;

/** Các bước chuyển trạng thái phòng hợp lệ. */
export const ROOM_STATUS_TRANSITIONS: Readonly<Record<RoomStatus, readonly RoomStatus[]>> = {
  [RoomStatus.DRAFT]: [RoomStatus.ACTIVE],
  [RoomStatus.ACTIVE]: [RoomStatus.READ_ONLY],
  [RoomStatus.READ_ONLY]: [RoomStatus.ACTIVE, RoomStatus.ARCHIVED],
  [RoomStatus.ARCHIVED]: [RoomStatus.ACTIVE],
};

/** DiscussionRoomConfig.creating_policy: ai được tạo bài viết trong phòng. */
export const CreatingPolicy = {
  ANYONE: 'anyone',
  STAFF_ONLY: 'staff_only',
} as const;
export type CreatingPolicy = ValueOf<typeof CreatingPolicy>;

/** DiscussionRoomConfig.review_policy: bài viết hiển thị ngay hay chờ duyệt. */
export const ReviewPolicy = {
  DIRECT: 'direct',
  APPROVAL: 'approval',
} as const;
export type ReviewPolicy = ValueOf<typeof ReviewPolicy>;

/** Quyền đăng bài hiệu lực của một người dùng trong phòng (không lưu DB). */
export const PostPermission = {
  DIRECT: 'direct',
  APPROVAL: 'approval',
  BLOCKED: 'blocked',
} as const;
export type PostPermission = ValueOf<typeof PostPermission>;

export const DEFAULT_ROOM_CONFIG = {
  creatingPolicy: CreatingPolicy.ANYONE,
  reviewPolicy: ReviewPolicy.DIRECT,
} as const;
