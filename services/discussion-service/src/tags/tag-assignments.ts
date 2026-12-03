import { BadRequestException } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { Tag } from './entities/tag.entity';
import { DiscussionTagAssignment } from './entities/discussion-tag-assignment.entity';
import {
  ACTIVE_TAG_ASSIGNMENT_STATUSES,
  TagAssignmentStatus,
  TagSource,
} from '../domain/tag.constants';

/**
 * Thao tác trên DiscussionTagAssignment, dùng chung cho đăng bài, sửa bài và kiểm duyệt.
 * - Tag đang có hiệu lực: status thuộc ACTIVE_TAG_ASSIGNMENT_STATUSES.
 * - Tag của bản sửa chờ duyệt: source = user, status = suggested, content_version = phiên bản nháp.
 * Tag.usage_count chỉ đếm tag có hiệu lực và được cập nhật cùng giao dịch.
 */
export async function requireTags(m: EntityManager, ids: string[]): Promise<Tag[]> {
  const tags = ids.length ? await m.findBy(Tag, { id: In(ids) }) : [];
  if (tags.length !== ids.length) throw new BadRequestException('One or more tags do not exist');
  return ids.map((id) => tags.find((tag) => tag.id === id)!);
}

/** Tag có hiệu lực của nhiều bài viết, giữ thứ tự gắn. */
export async function activeTagsByDiscussion(m: EntityManager, discussionIds: string[]) {
  const result = new Map<string, Tag[]>(discussionIds.map((id) => [id, []]));
  if (!discussionIds.length) return result;
  const rows = await m.find(DiscussionTagAssignment, {
    where: { discussionId: In(discussionIds), status: In([...ACTIVE_TAG_ASSIGNMENT_STATUSES]) },
    relations: { tag: true },
    order: { createdAt: 'ASC', id: 'ASC' },
  });
  for (const row of rows) {
    const list = result.get(row.discussionId)!;
    if (row.tag && !list.some((tag) => tag.id === row.tagId)) list.push(row.tag);
  }
  return result;
}

/** Tag của bản sửa đang chờ duyệt. */
export async function pendingTagIds(m: EntityManager, discussionId: string, contentVersion: number) {
  const rows = await m.find(DiscussionTagAssignment, {
    where: { discussionId, contentVersion, source: TagSource.USER, status: TagAssignmentStatus.SUGGESTED },
    order: { createdAt: 'ASC', id: 'ASC' },
  });
  return rows.map((row) => row.tagId);
}

async function adjustUsage(m: EntityManager, ids: string[], delta: number) {
  // Khóa theo thứ tự id cố định để tránh deadlock giữa các giao dịch cùng sửa tag.
  for (const id of [...new Set(ids)].sort()) {
    await m
      .createQueryBuilder()
      .update(Tag)
      .set({ usageCount: () => `GREATEST(usage_count + ${delta > 0 ? 1 : -1}, 0)` })
      .where('id = :id', { id })
      .execute();
  }
}

async function activeTagIds(m: EntityManager, discussionId: string) {
  const rows = await m.findBy(DiscussionTagAssignment, {
    discussionId,
    status: In([...ACTIVE_TAG_ASSIGNMENT_STATUSES]),
  });
  return [...new Set(rows.map((row) => row.tagId))];
}

/** Thay toàn bộ tag có hiệu lực của bài viết bằng danh sách mới. */
export async function replaceActiveTags(
  m: EntityManager,
  discussionId: string,
  tagIds: string[],
  contentVersion: number,
  status: TagAssignmentStatus = TagAssignmentStatus.ASSIGNED,
  reviewedBy: string | null = null,
  /** Tag người dùng nhận từ gợi ý AI (tagId → topicId): lưu source = ai, status = accepted. */
  aiChoices: ReadonlyMap<string, string | null> = new Map(),
) {
  const current = await activeTagIds(m, discussionId);
  const removed = current.filter((id) => !tagIds.includes(id));
  const added = tagIds.filter((id) => !current.includes(id));
  if (removed.length)
    await m.delete(DiscussionTagAssignment, {
      discussionId,
      tagId: In(removed),
      status: In([...ACTIVE_TAG_ASSIGNMENT_STATUSES]),
    });
  if (added.length)
    await m.insert(
      DiscussionTagAssignment,
      added.map((tagId) =>
        aiChoices.has(tagId)
          ? {
              discussionId, tagId, contentVersion, source: TagSource.AI, status: TagAssignmentStatus.ACCEPTED,
              topicId: aiChoices.get(tagId) ?? null, reviewedBy,
            }
          : { discussionId, tagId, contentVersion, source: TagSource.USER, status, reviewedBy },
      ),
    );
  await adjustUsage(m, removed, -1);
  await adjustUsage(m, added, 1);
}

/** Ghi tag của bản sửa chờ duyệt (thay bản đề xuất trước đó, nếu có). */
export async function proposeTags(m: EntityManager, discussionId: string, tagIds: string[], contentVersion: number) {
  await m.delete(DiscussionTagAssignment, {
    discussionId, source: TagSource.USER, status: TagAssignmentStatus.SUGGESTED,
  });
  if (tagIds.length)
    await m.insert(
      DiscussionTagAssignment,
      tagIds.map((tagId) => ({
        discussionId, tagId, contentVersion, source: TagSource.USER, status: TagAssignmentStatus.SUGGESTED,
      })),
    );
}

/** Kiểm duyệt viên duyệt bản sửa: tag đề xuất thành tag có hiệu lực. */
export async function acceptProposedTags(m: EntityManager, discussionId: string, contentVersion: number, reviewerId: string) {
  const proposed = await pendingTagIds(m, discussionId, contentVersion);
  await m.delete(DiscussionTagAssignment, {
    discussionId, source: TagSource.USER, status: TagAssignmentStatus.SUGGESTED,
  });
  await replaceActiveTags(m, discussionId, proposed, contentVersion, TagAssignmentStatus.ACCEPTED, reviewerId);
}

/** Kiểm duyệt viên từ chối bản sửa: giữ lại tag đề xuất với trạng thái rejected. */
export async function rejectProposedTags(m: EntityManager, discussionId: string, reviewerId: string) {
  await m.update(
    DiscussionTagAssignment,
    { discussionId, source: TagSource.USER, status: TagAssignmentStatus.SUGGESTED },
    { status: TagAssignmentStatus.REJECTED, reviewedBy: reviewerId },
  );
}

/** Bài viết bị xóa mềm thì tag của nó không còn được tính vào usage_count. */
export async function releaseUsage(m: EntityManager, discussionId: string) {
  await adjustUsage(m, await activeTagIds(m, discussionId), -1);
}
