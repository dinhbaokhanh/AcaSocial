import { EntityManager } from 'typeorm';

/**
 * Bảng hạ tầng ngoài ERD (giữ lại theo quyết định đồng bộ ERD): catalog_audits.
 * Không có entity; mọi câu SQL tới bảng này nằm tại đây.
 */
export const InfraTable = {
  CATALOG_AUDITS: 'catalog_audits',
} as const;

export const CatalogAuditAction = {
  ROOM_CREATED: 'room.created',
  ROOM_UPDATED: 'room.updated',
  ROOM_STATUS_CHANGED: 'room.status.changed',
} as const;

export async function recordCatalogAudit(
  m: EntityManager,
  entry: { entityId: string; actorId: string; action: string; before?: unknown; after: unknown },
) {
  await m.query(
    `INSERT INTO ${InfraTable.CATALOG_AUDITS} (entity_id, actor_id, action, before, after) VALUES ($1, $2, $3, $4, $5)`,
    [entry.entityId, entry.actorId, entry.action,
      entry.before === undefined ? null : JSON.stringify(entry.before), JSON.stringify(entry.after)],
  );
}
