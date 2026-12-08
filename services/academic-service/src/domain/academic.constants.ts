import { ValueOf } from './enum.util';

/** Trạng thái của Major, Course, Topic: đang hoạt động hoặc ngừng sử dụng. */
export const CatalogStatus = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
} as const;
export type CatalogStatus = ValueOf<typeof CatalogStatus>;

/** Độ dài cột theo ERD, dùng chung cho entity và DTO. */
export const ACADEMIC_LIMITS = {
  CATALOG_CODE_MAX: 40,
  CATALOG_NAME_MAX: 200,
  TOPIC_CODE_MAX: 80,
  TOPIC_NAME_MAX: 160,
  STATUS_MAX: 20,
  TOPIC_KEYWORDS_MAX: 50,
  TOPIC_KEYWORD_MAX: 80,
} as const;

/** Vai trò do Gateway gửi qua X-User-Role (khai báo gốc ở Identity Service). */
export const Role = {
  STUDENT: 'student',
  TEACHER: 'teacher',
  MODERATOR: 'moderator',
  ADMIN: 'admin',
} as const;
export type Role = ValueOf<typeof Role>;
