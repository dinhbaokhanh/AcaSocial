function text(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

export function contextualBody(type: string, data: Record<string, unknown>): string | null {
  const title = text(data.discussionTitle ?? data.title).slice(0, 300);
  if (type === 'discussion.created' && title) {
    return `Bạn đã tạo bài viết “${title}”.`;
  }
  if (type === 'comment.created') {
    const actor = data.isAnonymous === true
      ? 'Người dùng ẩn danh'
      : text(data.actorName) || 'Một người dùng';
    const post = title ? `bài viết “${title}”` : 'bài viết của bạn';
    const preview = text(data.commentPreview).slice(0, 180);
    return `${actor} đã bình luận vào ${post}.${preview ? ` “${preview}”` : ''}`;
  }
  if (type === 'comment.marked_helpful') {
    const marker = data.markerRole === 'teacher' ? 'Giảng viên' : 'Tác giả bài viết';
    return title
      ? `${marker} đã đánh dấu bình luận của bạn trong “${title}” là hữu ích.`
      : `${marker} đã đánh dấu bình luận của bạn là hữu ích.`;
  }
  if (type === 'discussion.moderated') {
    const post = title ? `“${title}”` : 'của bạn';
    const note = text(data.note).slice(0, 300);
    const reason = note ? ` Lý do: ${note}` : '';
    if (data.decision === 'delete') return `Bài viết ${post} đã bị gỡ sau khi kiểm duyệt.${reason}`;
    if (data.decision === 'allow') {
      return data.isRevision === true
        ? `Bản sửa của bài viết ${post} đã được duyệt.`
        : `Bài viết ${post} đã được duyệt và hiển thị công khai.`;
    }
    if (data.revisionRejected === true) {
      return data.decision === 'hold'
        ? `Bản sửa của bài viết ${post} cần chỉnh sửa thêm. Bản đã đăng vẫn hiển thị.${reason}`
        : `Bản sửa của bài viết ${post} không được duyệt. Bản đã đăng vẫn hiển thị.${reason}`;
    }
    return data.decision === 'hold'
      ? `Bài viết ${post} cần chỉnh sửa trước khi được duyệt.${reason}`
      : `Bài viết ${post} đã bị ẩn sau khi kiểm duyệt. Bạn có thể sửa và gửi lại.${reason}`;
  }
  if (type === 'mention.created') {
    return title
      ? `Bạn được nhắc đến trong “${title}”.`
      : 'Bạn được nhắc đến trong một cuộc thảo luận.';
  }
  return null;
}
