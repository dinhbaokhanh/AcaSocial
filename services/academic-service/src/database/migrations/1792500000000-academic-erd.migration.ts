import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lược đồ Academic theo ERD: năm bảng "Major", "Course", "MajorCourse", "Topic", "CourseTopic"
 * (tên bảng PascalCase, cột snake_case, ràng buộc đặt tên tường minh, thời gian timestamptz).
 *
 * Dữ liệu được chép từ các bảng cũ (majors, courses, major_courses, topics, course_topics).
 * Những phần ngoài ERD bị xóa: bảng universities, training_programs, academic_sources,
 * curricula, curriculum_courses và các cột provenance, source_url, university_id, official_code.
 * Bảng hạ tầng catalog_audits được giữ lại.
 *
 * Migration là ảnh chụp cố định: chỉ dùng giá trị literal, không import hằng số của ứng dụng.
 */
export class AcademicErd1792500000000 implements MigrationInterface {
  name = 'AcademicErd1792500000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
    await q.query(`CREATE TABLE "Major" (
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      code varchar(40) NOT NULL,
      name varchar(200) NOT NULL,
      description text NOT NULL DEFAULT '',
      status varchar(20) NOT NULL DEFAULT 'active',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT "PK_Major" PRIMARY KEY (id),
      CONSTRAINT "UQ_Major_code" UNIQUE (code))`);
    await q.query(`CREATE TABLE "Course" (
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      code varchar(40),
      name varchar(200) NOT NULL,
      description text NOT NULL DEFAULT '',
      status varchar(20) NOT NULL DEFAULT 'active',
      metadata_version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT "PK_Course" PRIMARY KEY (id),
      CONSTRAINT "UQ_Course_code" UNIQUE (code))`);
    await q.query(`CREATE TABLE "MajorCourse" (
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      major_id uuid NOT NULL,
      course_id uuid NOT NULL,
      course_type varchar(20) NOT NULL,
      recommended_semester integer,
      display_order integer NOT NULL DEFAULT 0,
      credits integer,
      CONSTRAINT "PK_MajorCourse" PRIMARY KEY (id),
      CONSTRAINT "UQ_MajorCourse_major_id_course_id" UNIQUE (major_id, course_id))`);
    await q.query(`CREATE TABLE "Topic" (
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      code varchar(80) NOT NULL,
      name varchar(160) NOT NULL,
      description text NOT NULL DEFAULT '',
      keywords jsonb NOT NULL DEFAULT '[]',
      parent_topic_id uuid,
      status varchar(20) NOT NULL DEFAULT 'active',
      taxonomy_version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT "PK_Topic" PRIMARY KEY (id),
      CONSTRAINT "UQ_Topic_code" UNIQUE (code),
      CONSTRAINT "CHK_Topic_parent_not_self" CHECK (parent_topic_id IS NULL OR parent_topic_id <> id))`);
    await q.query(`CREATE TABLE "CourseTopic" (
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      course_id uuid NOT NULL,
      topic_id uuid NOT NULL,
      relevance_weight real NOT NULL DEFAULT 1,
      CONSTRAINT "PK_CourseTopic" PRIMARY KEY (id),
      CONSTRAINT "UQ_CourseTopic_course_id_topic_id" UNIQUE (course_id, topic_id))`);

    if (await q.hasTable('majors'))
      await q.query(`INSERT INTO "Major" (id, code, name, description, status, created_at, updated_at)
        SELECT id, code, name, description, status, created_at, updated_at FROM majors`);
    if (await q.hasTable('courses'))
      await q.query(`INSERT INTO "Course" (id, code, name, description, status, metadata_version, created_at, updated_at)
        SELECT id, code, name, description, status, metadata_version, created_at, updated_at FROM courses`);
    if (await q.hasTable('major_courses'))
      await q.query(`INSERT INTO "MajorCourse" (id, major_id, course_id, course_type, recommended_semester, display_order, credits)
        SELECT mc.id, mc.major_id, mc.course_id, mc.course_type, mc.recommended_semester, mc.display_order, mc.credits
        FROM major_courses mc
        WHERE mc.major_id IN (SELECT id FROM "Major") AND mc.course_id IN (SELECT id FROM "Course")`);
    if (await q.hasTable('topics')) {
      await q.query(`INSERT INTO "Topic" (id, code, name, description, keywords, parent_topic_id, status, taxonomy_version, created_at, updated_at)
        SELECT id, code, name, description, keywords, NULLIF(parent_topic_id, id), status, taxonomy_version, created_at, updated_at FROM topics`);
      await q.query(`UPDATE "Topic" t SET parent_topic_id = NULL
        WHERE parent_topic_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Topic" p WHERE p.id = t.parent_topic_id)`);
    }
    if (await q.hasTable('course_topics'))
      await q.query(`INSERT INTO "CourseTopic" (id, course_id, topic_id, relevance_weight)
        SELECT id, course_id, topic_id, relevance_weight FROM course_topics
        WHERE course_id IN (SELECT id FROM "Course") AND topic_id IN (SELECT id FROM "Topic")`);

    await q.query(`ALTER TABLE "MajorCourse" ADD CONSTRAINT "FK_MajorCourse_major_id"
      FOREIGN KEY (major_id) REFERENCES "Major"(id) ON DELETE CASCADE ON UPDATE NO ACTION`);
    await q.query(`ALTER TABLE "MajorCourse" ADD CONSTRAINT "FK_MajorCourse_course_id"
      FOREIGN KEY (course_id) REFERENCES "Course"(id) ON DELETE RESTRICT ON UPDATE NO ACTION`);
    await q.query(`ALTER TABLE "Topic" ADD CONSTRAINT "FK_Topic_parent_topic_id"
      FOREIGN KEY (parent_topic_id) REFERENCES "Topic"(id) ON DELETE RESTRICT ON UPDATE NO ACTION`);
    await q.query(`ALTER TABLE "CourseTopic" ADD CONSTRAINT "FK_CourseTopic_course_id"
      FOREIGN KEY (course_id) REFERENCES "Course"(id) ON DELETE CASCADE ON UPDATE NO ACTION`);
    await q.query(`ALTER TABLE "CourseTopic" ADD CONSTRAINT "FK_CourseTopic_topic_id"
      FOREIGN KEY (topic_id) REFERENCES "Topic"(id) ON DELETE CASCADE ON UPDATE NO ACTION`);
    await q.query('CREATE INDEX "IDX_MajorCourse_course_id" ON "MajorCourse" (course_id)');
    await q.query('CREATE INDEX "IDX_Topic_parent_topic_id" ON "Topic" (parent_topic_id)');
    await q.query('CREATE INDEX "IDX_CourseTopic_topic_id" ON "CourseTopic" (topic_id)');

    for (const table of [
      'curriculum_courses', 'curricula', 'course_topics', 'major_courses', 'training_programs',
      'topics', 'courses', 'majors', 'universities', 'academic_sources',
    ])
      await q.query(`DROP TABLE IF EXISTS ${table} CASCADE`);
  }

  async down(): Promise<void> {
    throw new Error('AcademicErd1792500000000 cannot be reverted; restore from backup instead');
  }
}
