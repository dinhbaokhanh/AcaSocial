import { apiFetch, apiPatch } from "./client";
export type ReviewDecision = "allow" | "hide" | "hold";

export const REPORT_REASONS = [
  { value: 'spam', label: 'Nội dung rác (spam)' },
  { value: 'harassment', label: 'Quấy rối' },
  { value: 'hate', label: 'Công kích thù ghét' },
  { value: 'threat', label: 'Đe dọa' },
  { value: 'privacy', label: 'Lộ thông tin riêng tư' },
  { value: 'other', label: 'Lý do khác' },
];

export interface Step7AnalysisResult {
  label: "CLEAN" | "OFFENSIVE" | "HATE" | "SPAM";
  moderation_label?: Step7AnalysisResult["label"] | null;
  route: "low_risk" | "review" | "review_high";
  violation_score: number;
  label_source?: "direct_insult_rule" | "repetition_rule" | null;
}

export function getModerationLabel(result: Step7AnalysisResult): Step7AnalysisResult["label"] | null {
  if (result.moderation_label !== undefined) return result.moderation_label;
  return result.label === "CLEAN" && result.route !== "low_risk" ? null : result.label;
}

export interface PendingContent {
  id: string;
  entityType: "discussion";
  title: string;
  content: string;
  contentVersion: number;
  createdAt: string;
  updatedAt: string;
  author?: { fullName: string; avatarUrl?: string };
  authorId: string | null;
  isAnonymous: boolean;
  roomId: string | null;
  roomName: string;
  moderationStatus: "pending" | "approved" | "hidden";
  visibility: "visible" | "held" | "hidden";
  isRevision: boolean;
  moderationNote: string;
  aiAnalysis?: {
    state: "pending" | "processing" | "succeeded" | "failed";
    step7: Step7AnalysisResult | null;
  } | null;
  media: { mediaId: string }[];
  reviews: {
    id: string;
    decision: ReviewDecision | "delete";
    note: string;
    reviewerId: string;
    createdAt: string;
    contentVersion: number;
  }[];
}
export interface ModerationQueue {
  data: PendingContent[];
  counts: Record<"pending" | "approved" | "hidden", number>;
  meta: { page: number; totalItems: number; totalPages: number };
}
type ReviewTarget = Pick<PendingContent, "id" | "entityType" | "moderationStatus" | "contentVersion" | "content">;

export const moderationApi = {
  pending: (status = "pending", page = 1, roomId = "", search = "", signal?: AbortSignal) =>
    apiFetch<ModerationQueue>(
      `/api/moderation/pending?${new URLSearchParams({ status, page: String(page), ...(roomId ? { roomId } : {}), ...(search ? { search } : {}) })}`,
      { method: "GET", auth: true, signal },
    ),
  review: (item: ReviewTarget, decision: ReviewDecision | "delete", note: string) =>
    apiPatch(`/api/moderation/${item.entityType}/${item.id}`, {
      decision,
      expectedModerationStatus: item.moderationStatus,
      expectedVersion: item.contentVersion,
      expectedContent: item.content,
      note,
    }),
};
