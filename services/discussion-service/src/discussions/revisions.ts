import { EntityManager } from 'typeorm';
import { DiscussionRevision } from './entities/discussion-revision.entity';
import { RevisionType } from '../domain/discussion.constants';

/** Bản sửa đang chờ duyệt mới nhất của bài viết (nếu có). */
export function latestPendingRevision(m: EntityManager, discussionId: string) {
  return m.findOne(DiscussionRevision, {
    where: { discussionId, revisionType: RevisionType.PENDING },
    order: { contentVersion: 'DESC' },
  });
}

/** Đổi loại của mọi bản sửa đang chờ duyệt (bị thay thế, bị từ chối hoặc được xuất bản). */
export async function closePendingRevisions(m: EntityManager, discussionId: string, to: RevisionType) {
  await m.update(DiscussionRevision, { discussionId, revisionType: RevisionType.PENDING }, { revisionType: to });
}

export function saveRevision(
  m: EntityManager,
  revision: Pick<DiscussionRevision, 'discussionId' | 'contentVersion' | 'title' | 'content' | 'revisionType' | 'editedBy'>,
) {
  return m.save(DiscussionRevision, m.create(DiscussionRevision, revision));
}
