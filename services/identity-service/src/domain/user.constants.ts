import { ValueOf } from './enum.util';

/**
 * Vai trò người dùng (User.role).
 * - student   : người dùng thông thường, mặc định khi đăng ký
 * - teacher   : giảng viên
 * - moderator : kiểm duyệt nội dung toàn hệ thống, do admin bổ nhiệm
 * - admin     : toàn quyền quản trị
 */
export const Role = {
  STUDENT: 'student',
  TEACHER: 'teacher',
  MODERATOR: 'moderator',
  ADMIN: 'admin',
} as const;
export type Role = ValueOf<typeof Role>;

export const ASSIGNABLE_ROLES = [
  Role.TEACHER,
  Role.MODERATOR,
  Role.STUDENT,
] as const;
export type AssignableRoles = (typeof ASSIGNABLE_ROLES)[number];

/** Phạm vi hiển thị hồ sơ (User.privacy). */
export const Privacy = {
  PUBLIC: 'public',
  PRIVATE: 'private',
} as const;
export type Privacy = ValueOf<typeof Privacy>;

/** Độ dài cột theo ERD, dùng chung cho entity và DTO. */
export const USER_LIMITS = {
  USERNAME_MAX: 255,
  FULL_NAME_MAX: 255,
  EMAIL_MAX: 255,
  URL_MAX: 255,
  ROLE_MAX: 25,
  AUDIT_ROLE_MAX: 25,
} as const;
