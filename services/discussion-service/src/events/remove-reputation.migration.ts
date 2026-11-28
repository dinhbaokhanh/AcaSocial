import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Gỡ bỏ toàn bộ hạ tầng điểm uy tín (gamification) khỏi discussion_db.
 *
 * Tính năng gamification đã được đưa về danh sách "tính năng cần phát triển thêm" (xem README).
 * Các migration reputation cũ vẫn được giữ nguyên để lịch sử migration của database đã triển khai
 * không bị lệch; migration này chỉ dọn sạch trigger, hàm, bảng và event còn tồn đọng.
 */
export class RemoveReputation1792300000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    // Trigger điểm uy tín là DEFERRABLE: cho chúng chạy ngay để không còn sự kiện chờ khi DROP.
    await q.query('SET CONSTRAINTS ALL IMMEDIATE');
    await q.query(`DO $$
      DECLARE t record;
      BEGIN
        FOR t IN
          SELECT tg.tgname, tg.tgrelid::regclass AS rel
            FROM pg_trigger tg JOIN pg_proc p ON p.oid = tg.tgfoid
           WHERE p.proname = 'emit_reputation_snapshot' AND NOT tg.tgisinternal
        LOOP
          EXECUTE format('DROP TRIGGER IF EXISTS %I ON %s', t.tgname, t.rel);
        END LOOP;
      END $$;`);
    await q.query('DROP FUNCTION IF EXISTS emit_reputation_snapshot()');
    await q.query('DROP FUNCTION IF EXISTS reputation_snapshot(uuid)');
    await q.query('DROP FUNCTION IF EXISTS reputation_journal_manifest(reputation_journal)');
    await q.query(`DROP TABLE IF EXISTS reputation_exports, reputation_journal, reputation_emissions,
      reputation_aggregates, reputation_legacy_acceptances, reputation_source_config CASCADE`);
    await q.query("DELETE FROM discussion_outbox WHERE event_type = 'reputation.content.changed'");
  }

  async down(): Promise<void> {
    throw new Error('Gamification đã bị gỡ bỏ; không hỗ trợ khôi phục hạ tầng điểm uy tín.');
  }
}
