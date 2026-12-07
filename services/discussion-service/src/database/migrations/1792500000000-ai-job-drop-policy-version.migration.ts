import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * ERD AIModerationJob không có cột policy_version; khóa duy nhất là (case_id, content_version).
 * Phiên bản chính sách vẫn được ghi ở bảng hạ tầng ai_inference_runs.
 * Nếu một hồ sơ có nhiều tác vụ cho cùng phiên bản bài (khác policy_version), giữ tác vụ mới nhất.
 *
 * Migration là ảnh chụp cố định: chỉ dùng giá trị literal, không import hằng số của ứng dụng.
 */
export class AiJobDropPolicyVersion1792500000000 implements MigrationInterface {
  name = 'AiJobDropPolicyVersion1792500000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`DELETE FROM "AIModerationJob" j
      USING "AIModerationJob" newer
      WHERE j.case_id = newer.case_id AND j.content_version = newer.content_version
        AND (j.created_at, j.id) < (newer.created_at, newer.id)`);
    await q.query(`ALTER TABLE "AIModerationJob"
      DROP CONSTRAINT IF EXISTS "UQ_AIModerationJob_case_id_content_version_policy_version"`);
    await q.query('ALTER TABLE "AIModerationJob" DROP COLUMN IF EXISTS policy_version');
    await q.query(`ALTER TABLE "AIModerationJob"
      ADD CONSTRAINT "UQ_AIModerationJob_case_id_content_version" UNIQUE (case_id, content_version)`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "AIModerationJob"
      DROP CONSTRAINT IF EXISTS "UQ_AIModerationJob_case_id_content_version"`);
    await q.query(`ALTER TABLE "AIModerationJob"
      ADD COLUMN IF NOT EXISTS policy_version varchar(100) NOT NULL DEFAULT 'v1'`);
    await q.query(`ALTER TABLE "AIModerationJob"
      ADD CONSTRAINT "UQ_AIModerationJob_case_id_content_version_policy_version"
      UNIQUE (case_id, content_version, policy_version)`);
  }
}
