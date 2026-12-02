import { apiFetch, apiGet } from "./client";

export interface MediaUploadResponse {
  scanStatus: 'clean' | 'unverified';
  scannedAt?: string | null;
  id: string;
  secureUrl: string;
  mimeType: string;
  sizeBytes: number;
  originalName?: string;
}

export const mediaApi = {
  get: (id: string) =>
    apiGet<MediaUploadResponse>(`/api/media/${encodeURIComponent(id)}`),
  upload: async (file: File): Promise<MediaUploadResponse> => {
    const formData = new FormData();
    formData.append("file", file);
    const extension = file.name.split(".").pop()?.toLowerCase();
    formData.append(
      "category",
      file.type.startsWith("image/")
        ? "image"
        : ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx"].includes(
              extension ?? "",
            )
          ? "document"
          : "code",
    );

    const asset = await apiFetch<MediaUploadResponse>('/api/media/upload', {
      method: "POST",
      auth: true,
      body: formData,
    });
    return { ...asset, originalName: file.name };
  },

  delete: (id: string) =>
    apiFetch<{ message: string }>(`/api/media/${id}`, {
      method: "DELETE",
      auth: true,
    }),
};
