import { useEffect, useState } from "react";
import { AttachmentPicker } from "@/components/academic/Attachments";
import { MarkdownEditor } from "@/components/shared/MarkdownEditor";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { mediaApi, type MediaUploadResponse } from "@/lib/api/media";
import { tagsApi } from "@/lib/api/tags";
import { MAX_TAG_COUNT, MAX_TITLE_LENGTH } from "@/lib/constants";
import type { Discussion, Tag, UpdateDiscussionPayload } from "@/types";
import styles from "./post-detail.module.css";

type EditFields = UpdateDiscussionPayload & { title: string; content: string };

export function EditPostForm({ post, busy, onSave, onCancel }: {
  post: Discussion;
  busy: boolean;
  onSave: (payload: EditFields) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(post.pendingDraft?.title ?? post.title);
  const [content, setContent] = useState(post.pendingDraft?.content ?? post.content);
  const [initialTags] = useState(() => (post.pendingDraft?.tagIds ?? post.tags.map((tag) => tag.id)).map((id) => ({
    id,
    name: post.tags.find((tag) => tag.id === id)?.name,
  })));
  const [initialMedia] = useState(() => post.media?.map((file) => file.mediaId) ?? []);
  const [tags, setTags] = useState(initialTags);
  const [tagSearch, setTagSearch] = useState("");
  const [tagOptions, setTagOptions] = useState<Tag[]>([]);
  const [tagError, setTagError] = useState(false);
  const [tagRetry, setTagRetry] = useState(0);
  const canEditFiles = !!post.isMine;
  const [files, setFiles] = useState<MediaUploadResponse[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(canEditFiles && initialMedia.length > 0);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let active = true;
    for (const tag of initialTags) {
      if (tag.name) continue;
      void tagsApi.get(tag.id).then((resolved) => {
        if (active) setTags((current) => current.map((item) => item.id === tag.id ? resolved : item));
      }).catch(() => {});
    }
    return () => { active = false; };
  }, [initialTags]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void tagsApi.list(1, 25, tagSearch.trim()).then((response) => {
        if (active) {
          setTagOptions(response.data);
          setTagError(false);
        }
      }).catch(() => { if (active) setTagError(true); });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [tagRetry, tagSearch]);

  useEffect(() => {
    if (!canEditFiles || initialMedia.length === 0) return;
    let active = true;
    void Promise.all(initialMedia.map((id, index) => mediaApi.get(id).catch((): MediaUploadResponse => ({
      id, originalName: `Tệp đính kèm ${index + 1}`, mimeType: '', secureUrl: '', sizeBytes: 0, scanStatus: 'unverified',
    })))).then((attachments) => {
      if (active) {
        setFiles(attachments);
        setLoadingFiles(false);
      }
    });
    return () => { active = false; };
  }, [canEditFiles, initialMedia]);

  const locked = busy || uploading || loadingFiles;

  return (
    <form className={styles.editForm} onSubmit={(event) => {
      event.preventDefault();
      if (locked) return;
      const tagIds = tags.map(({ id }) => id);
      const mediaIds = files.map(({ id }) => id);
      onSave({
        title, content, expectedVersion: post.contentVersion,
        ...(tagIds.length !== initialTags.length || tagIds.some((id, index) => id !== initialTags[index]?.id) ? { tagIds } : {}),
        ...(canEditFiles && (mediaIds.length !== initialMedia.length || mediaIds.some((id, index) => id !== initialMedia[index])) ? { mediaIds } : {}),
      });
    }}>
      <Input id="edit-title" label="Tiêu đề" value={title} minLength={10} maxLength={MAX_TITLE_LENGTH} onChange={(e) => setTitle(e.target.value)} required />
      <MarkdownEditor id="edit-content" label="Nội dung" value={content} minLength={20} maxLength={100000} rows={8} onChange={setContent} required />
      <fieldset className={styles.editTags} disabled={busy}>
        <legend>Tag của bài viết</legend>
        <div className={styles.editTagList}>
          {tags.map((tag, index) => (
            <Button type="button" key={tag.id} variant="outline" size="sm" onClick={() => setTags((current) => current.filter(({ id }) => id !== tag.id))}>
              Gỡ {tag.name ?? `tag ${index + 1}`}
            </Button>
          ))}
        </div>
        <Input id="edit-tag-search" type="search" label="Tìm tag để thêm" value={tagSearch} onChange={(event) => setTagSearch(event.target.value)} />
        <select aria-label="Thêm tag" value="" disabled={tags.length >= MAX_TAG_COUNT} onChange={(event) => {
          const selected = tagOptions.find((item) => item.id === event.target.value);
          if (selected) setTags((current) => [...current, selected]);
        }}>
          <option value="">Chọn tag</option>
          {tagOptions.filter((option) => !tags.some((tag) => tag.id === option.id)).map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
        </select>
        {tags.length >= MAX_TAG_COUNT && <p>Bài viết có tối đa {MAX_TAG_COUNT} tag.</p>}
        {tagError && <p role="alert">Không tải được danh mục tag. <Button type="button" variant="ghost" onClick={() => setTagRetry((value) => value + 1)}>Thử lại</Button></p>}
      </fieldset>
      {loadingFiles && <p role="status">Đang tải tệp đính kèm…</p>}
      {canEditFiles && !loadingFiles && <AttachmentPicker files={files} onChange={setFiles} onBusy={setUploading} />}
      <div className={styles.editActions}>
        <Button type="submit" disabled={locked}>Lưu thay đổi</Button>
        <Button variant="ghost" type="button" disabled={busy} onClick={onCancel}>Hủy</Button>
      </div>
    </form>
  );
}
