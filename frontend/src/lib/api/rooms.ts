import { apiGet, apiPost, apiPatch } from "./client";
import type { PostingPolicy, Room, RoomType } from "@/types";

function query(type?: RoomType, parentRoomId?: string) {
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  if (parentRoomId) params.set("parentRoomId", parentRoomId);
  const value = params.toString();
  return value ? `?${value}` : "";
}

export type PolicyAudit = {
  id: string;
  actor_id: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  created_at: string;
};
export interface CreateRoomInput { slug: string; name: string; description: string; roomType: RoomType; parentRoomId?: string; majorId?: string; majorCourseId?: string; }
export const roomsApi = {
  create: (body: CreateRoomInput) => apiPost<Room>('/api/rooms', body, true),
  update: (id: string, body: { name: string; description: string; expectedVersion: number }) => apiPatch<Room>(`/api/rooms/${id}`, body),
  status: (id: string, status: Room['status'], expectedVersion: number, reason: string) => apiPatch<Room>(`/api/rooms/${id}/status`, { status, expectedVersion, reason }),
  policyHistory: (id: string) =>
    apiGet<PolicyAudit[]>(`/api/rooms/${id}/policy-history`, true),
  policy: (
    id: string,
    body: { reviewPolicy?: Room["reviewPolicy"]; postingPolicy?: PostingPolicy },
  ) => apiPatch<Room>(`/api/rooms/${id}/policy`, body),
  list: (type?: RoomType, parentRoomId?: string) =>
    apiGet<Room[]>(`/api/rooms${query(type, parentRoomId)}`),
  get: (idOrSlug: string) => apiGet<Room>(`/api/rooms/${idOrSlug}`),
};
