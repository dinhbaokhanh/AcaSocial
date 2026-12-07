import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bỏ các cột không có trong ERD Academic:
 * Course.metadata_version, MajorCourse.course_type, recommended_semester, display_order, credits,
 * Topic.keywords. Dữ liệu trong các cột này bị xóa.
 *
 * Migration là ảnh chụp cố định: chỉ dùng giá trị literal, không import hằng số của ứng dụng.
 */
export class DropNonErdColumns1792700000000 implements MigrationInterface {
  name = 'DropNonErdColumns1792700000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "Course" DROP COLUMN IF EXISTS metadata_version');
    await q.query(`ALTER TABLE "MajorCourse"
      DROP COLUMN IF EXISTS course_type,
      DROP COLUMN IF EXISTS recommended_semester,
      DROP COLUMN IF EXISTS display_order,
      DROP COLUMN IF EXISTS credits`);
    await q.query('ALTER TABLE "Topic" DROP COLUMN IF EXISTS keywords');
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "Course" ADD COLUMN IF NOT EXISTS metadata_version integer NOT NULL DEFAULT 1');
    await q.query(`ALTER TABLE "MajorCourse"
      ADD COLUMN IF NOT EXISTS course_type varchar(20) NOT NULL DEFAULT 'required',
      ADD COLUMN IF NOT EXISTS recommended_semester integer,
      ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS credits integer`);
    await q.query(`ALTER TABLE "Topic" ADD COLUMN IF NOT EXISTS keywords jsonb NOT NULL DEFAULT '[]'`);
  }
}
