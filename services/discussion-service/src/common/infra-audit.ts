import { EntityManager } from 'typeorm';

/**
 * Bảng hạ tầng ngoài ERD (giữ lại theo quyết định đồng bộ ERD): catalog_audits, room_policy_audits.
 * Không có entity; mọi câu SQL tới hai bảng này nằm tại đây.
 */
export const InfraTable = {
  CATALOG_AUDITS: 'catalog_audits',
  ROOM_POLICY_AUDITS: 'room_policy_audits',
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

export async function recordPolicyAudit(
  m: EntityManager,
  entry: { roomId: string; actorId: string; before: unknown; after: unknown },
) {
  await m.query(
    `INSERT INTO ${InfraTable.ROOM_POLICY_AUDITS} (room_id, actor_id, before, after) VALUES ($1, $2, $3, $4)`,
    [entry.roomId, entry.actorId, JSON.stringify(entry.before), JSON.stringify(entry.after)],
  );
}

export function policyHistory(m: EntityManager, roomId: string, limit = 50) {
  return m.query(
    `SELECT id, actor_id, before, after, created_at FROM ${InfraTable.ROOM_POLICY_AUDITS}
     WHERE room_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [roomId, limit],
  );
}
