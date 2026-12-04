import { EntityManager } from 'typeorm';

/**
 * Bảng hạ tầng catalog_audits (ngoài ERD, được giữ lại): nhật ký tạo/sửa môn học và đổi trạng thái theo liên kết ngành.
 * Mọi câu SQL tới bảng này nằm tại đây.
 */
export const CatalogAuditAction = {
  COURSE_CREATED: 'course.created',
  COURSE_UPDATED: 'course.updated',
  COURSE_ACTIVATED: 'course.activated',
  COURSE_DEACTIVATED: 'course.deactivated',
} as const;
export type CatalogAuditAction = (typeof CatalogAuditAction)[keyof typeof CatalogAuditAction];

export function recordCatalogAudit(
  m: EntityManager,
  entry: { entityId: string; actorId: string; action: CatalogAuditAction; before?: unknown; after: unknown },
) {
  return m.query(
    'INSERT INTO catalog_audits (entity_id, actor_id, action, before, after) VALUES ($1, $2, $3, $4, $5)',
    [entry.entityId, entry.actorId, entry.action,
      entry.before === undefined ? null : JSON.stringify(entry.before), JSON.stringify(entry.after)],
  );
}
