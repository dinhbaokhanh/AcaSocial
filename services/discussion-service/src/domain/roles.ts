import { ValueOf, isOneOf } from './enum.util';

/** Vai trò người dùng do Identity Service cấp (User.role). */
export const Role = {
  STUDENT: 'student',
  TEACHER: 'teacher',
  MODERATOR: 'moderator',
  ADMIN: 'admin',
} as const;
export type Role = ValueOf<typeof Role>;

/** Vai trò được quản lý phòng, kiểm duyệt nội dung và thao tác trên nội dung của người khác. */
export const STAFF_ROLES: readonly Role[] = [Role.ADMIN, Role.MODERATOR];

export function isStaffRole(role: string | null | undefined): boolean {
  return isOneOf(STAFF_ROLES, role);
}
