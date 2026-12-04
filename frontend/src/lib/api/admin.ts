import { apiGet, apiPatch } from './client';
import type { PaginatedResponse, Role, User } from '@/types';
export interface RoleAudit { id: string; oldRole: Role; newRole: Role; reason: string; changedBy: string; createdAt: string; }
export type UserSort = 'newest' | 'oldest' | 'name';
export const adminApi = {
  users: (
    { page, limit = 20, search, role, sort = 'newest' }: { page: number; limit?: number; search?: string; role?: Role | ''; sort?: UserSort },
    signal?: AbortSignal,
  ) => {
    const query = new URLSearchParams({ page: String(page), limit: String(limit), sort });
    if (search) query.set('search', search);
    if (role) query.set('role', role);
    return apiGet<PaginatedResponse<User>>(`/api/admin/users?${query}`, true, signal);
  },
  changeRole: (id: string, role: Role, reason: string) => apiPatch<User>(`/api/admin/users/${id}/role`, { role, reason }),
  audits: (id: string) => apiGet<RoleAudit[]>(`/api/admin/users/${id}/role-audits`),
};
