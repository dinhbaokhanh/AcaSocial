/**
 * Giới hạn nghiệp vụ dùng chung cho DTO (decorator cần hằng số lúc biên dịch) và service.
 * Độ dài tối đa bám theo kiểu cột trong ERD.
 */
export const LIMITS = {
  ROOM_NAME: { min: 3, max: 200 },
  ROOM_DESCRIPTION_MAX: 10_000,
  ROOM_STATUS_REASON: { min: 3, max: 1000 },
  DISCUSSION_TITLE: { min: 10, max: 300 },
  DISCUSSION_CONTENT: { min: 20, max: 100_000 },
  COMMENT_CONTENT: { min: 1, max: 20_000 },
  TAG_NAME: { min: 1, max: 100 },
  TAG_DESCRIPTION_MAX: 2000,
  TAGS_PER_DISCUSSION: { min: 1, max: 5 },
  MEDIA_PER_DISCUSSION_MAX: 10,
  REPORT_DETAILS_MAX: 2000,
  MODERATION_NOTE_MAX: 2000,
  SEARCH_MAX: 200,
  TAG_SUGGESTION_CONTENT_MAX: 20_000,
} as const;
