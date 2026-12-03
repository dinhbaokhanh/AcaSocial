import type { EntityManager } from 'typeorm';
import { ModerationCase } from './entities/moderation-case.entity';
import { AIModerationJob } from './entities/ai-moderation-job.entity';
import { CaseStatus } from '../domain/moderation.constants';

/**
 * Mở hồ sơ kiểm duyệt cho một phiên bản bài viết và xếp tác vụ AI vào hàng đợi.
 * case_id và moderation_case_id của AIModerationJob luôn cùng giá trị (giữ đúng ERD).
 */
export async function enqueueDiscussionAnalysis(
  m: EntityManager,
  post: { id: string; contentVersion: number; title: string; content: string },
  policyVersion: string,
): Promise<ModerationCase> {
  const item = await m.save(ModerationCase, m.create(ModerationCase, {
    entityId: post.id,
    discussionId: post.id,
    contentVersion: post.contentVersion,
    status: CaseStatus.OPEN,
    reportCount: 0,
  }));
  await m.insert(AIModerationJob, {
    caseId: item.id,
    moderationCaseId: item.id,
    contentVersion: post.contentVersion,
    policyVersion,
    title: post.title,
    content: post.content,
  });
  return item;
}
