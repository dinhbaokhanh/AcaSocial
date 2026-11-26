import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Bỏ loại bài câu hỏi: điểm "câu trả lời được chấp nhận" được thay bằng điểm "được đánh dấu hữu ích".
 * Thêm một bộ quy tắc mới dựa trên bộ quy tắc hiện hành; các bộ quy tắc cũ giữ nguyên để tính lại lịch sử.
 */
export class HelpfulMarkRules1792600000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`INSERT INTO rule_sets(config, reason)
      SELECT (config - 'acceptedPoints') || '{"helpfulAuthorPoints":15,"helpfulTeacherPoints":25}'::jsonb,
        'Thay điểm câu trả lời được chấp nhận bằng điểm được đánh dấu hữu ích'
      FROM rule_sets ORDER BY version DESC LIMIT 1`);
  }
  async down(q: QueryRunner) {
    await q.query(`DELETE FROM rule_sets WHERE version = (SELECT max(version) FROM rule_sets) AND config ? 'helpfulAuthorPoints'`);
  }
}
