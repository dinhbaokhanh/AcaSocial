import { apiGet, apiPatch } from './client';
import type { PaginatedResponse, Role, User } from '@/types';
export interface RoleAudit { id: string; oldRole: Role; newRole: Role; reason: string; changedBy: string; createdAt: string; }
export const adminApi = {
  users: (page: number, search: string, role: Role | '', signal?: AbortSignal) => {
    const query = new URLSearchParams({ page: String(page), limit: '20' });
    if (search) query.set('search', search);
    if (role) query.set('role', role);
    return apiGet<PaginatedResponse<User>>(`/api/admin/users?${query}`, true, signal);
  },
  changeRole: (id: string, role: Role, reason: string) => apiPatch<User>(`/api/admin/users/${id}/role`, { role, reason }),
  audits: (id: string) => apiGet<RoleAudit[]>(`/api/admin/users/${id}/role-audits`),
};
