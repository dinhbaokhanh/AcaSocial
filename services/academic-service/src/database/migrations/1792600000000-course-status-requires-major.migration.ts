import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Môn học chỉ hoạt động khi đã gắn vào ít nhất một ngành:
 * chuyển các môn đang 'active' mà chưa có dòng "MajorCourse" nào sang 'inactive'.
 *
 * Migration là ảnh chụp cố định: chỉ dùng giá trị literal, không import hằng số của ứng dụng.
 */
export class CourseStatusRequiresMajor1792600000000 implements MigrationInterface {
  name = 'CourseStatusRequiresMajor1792600000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE "Course" c SET status = 'inactive', metadata_version = metadata_version + 1
      WHERE c.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM "MajorCourse" mc WHERE mc.course_id = c.id)`);
  }

  async down(): Promise<void> {
    // Chỉ đổi dữ liệu; không biết môn nào từng 'active' nên không khôi phục.
  }
}
