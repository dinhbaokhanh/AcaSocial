import { EntityManager, In } from 'typeorm';
import { ModerationCase } from './entities/moderation-case.entity';
import { ContentReport } from './entities/content-report.entity';
import { ModerationAuditLog } from './entities/moderation-audit-log.entity';
import { ACTIVE_CASE_STATUSES, AuditAction, CaseStatus, ReportStatus } from '../domain/moderation.constants';

/** Hồ sơ đang mở của một phiên bản bài viết; tạo mới nếu chưa có (mọi quyết định kiểm duyệt đều thuộc một hồ sơ). */
export async function openCaseFor(m: EntityManager, discussionId: string, contentVersion: number) {
  const existing = await m.findOne(ModerationCase, {
    where: { discussionId, contentVersion, status: In([...ACTIVE_CASE_STATUSES]) },
    order: { createdAt: 'DESC' },
    lock: { mode: 'pessimistic_write' },
  });
  if (existing) return existing;
  const created = await m.save(ModerationCase, m.create(ModerationCase, {
    entityId: discussionId, discussionId, contentVersion, status: CaseStatus.OPEN, reportCount: 0,
  }));
  return created;
}

/** Đóng các hồ sơ đang mở (của một phiên bản, hoặc mọi phiên bản khi nội dung bị xóa) và báo cáo thuộc hồ sơ. */
export async function resolveCases(m: EntityManager, discussionId: string, contentVersion: number | null) {
  const cases = await m.findBy(ModerationCase, {
    discussionId,
    status: In([...ACTIVE_CASE_STATUSES]),
    ...(contentVersion === null ? {} : { contentVersion }),
  });
  if (!cases.length) return [];
  const ids = cases.map((c) => c.id);
  await m.update(ModerationCase, { id: In(ids) }, { status: CaseStatus.RESOLVED, resolvedAt: new Date() });
  await m.update(ContentReport, { moderationCaseId: In(ids) }, { status: ReportStatus.RESOLVED });
  return cases;
}

export function audit(
  m: EntityManager,
  entry: { moderationCaseId: string; entityId: string; actorId: string; action: AuditAction; note?: string },
) {
  return m.insert(ModerationAuditLog, { ...entry, note: entry.note ?? '' });
}
