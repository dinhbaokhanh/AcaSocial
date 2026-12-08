import { apiGet, apiPost, apiPatch } from "./client";
import type { CreatingPolicy, ReviewPolicy, Room, RoomType } from "@/types";

function query(type?: RoomType, parentDiscussionRoomId?: string) {
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  if (parentDiscussionRoomId) params.set("parentDiscussionRoomId", parentDiscussionRoomId);
  const value = params.toString();
  return value ? `?${value}` : "";
}

export type PolicyAudit = {
  id: string;
  oldCreatingPolicy: CreatingPolicy;
  oldReviewPolicy: ReviewPolicy;
  newCreatingPolicy: CreatingPolicy;
  newReviewPolicy: ReviewPolicy;
  changedBy: string;
  createdAt: string;
};
export interface CreateRoomInput {
  name: string;
  description: string;
  roomType: RoomType;
  parentDiscussionRoomId?: string;
  majorId?: string;
  majorCourseId?: string;
  creatingPolicy?: CreatingPolicy;
  reviewPolicy?: ReviewPolicy;
}
export const roomsApi = {
  create: (body: CreateRoomInput) => apiPost<Room>('/api/rooms', body, true),
  update: (id: string, body: { name: string; description: string }) => apiPatch<Room>(`/api/rooms/${id}`, body),
  status: (id: string, status: Room['status'], reason: string) => apiPatch<Room>(`/api/rooms/${id}/status`, { status, reason }),
  policyHistory: (id: string) =>
    apiGet<PolicyAudit[]>(`/api/rooms/${id}/policy-history`, true),
  /** Cập nhật DiscussionRoomConfig của phòng. */
  config: (id: string, body: { reviewPolicy?: ReviewPolicy; creatingPolicy?: CreatingPolicy }) =>
    apiPatch<Room>(`/api/rooms/${id}/config`, body),
  list: (type?: RoomType, parentDiscussionRoomId?: string) =>
    apiGet<Room[]>(`/api/rooms${query(type, parentDiscussionRoomId)}`),
  get: (id: string) => apiGet<Room>(`/api/rooms/${id}`),
};
