import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Đơn giản hóa mô hình diễn đàn:
 * - Bỏ thành viên room và lịch ngừng hoạt động room. Mọi room công khai với người đã đăng nhập;
 *   chính sách đăng bài chỉ còn "anyone" hoặc "staff_only".
 * - Bỏ loại bài câu hỏi: chỉ còn bài thảo luận. Câu trả lời cũ được chuyển thành bình luận cấp 1
 *   (giữ nguyên id), lời giải cũ được chuyển thành lượt "đánh dấu hữu ích" của tác giả bài viết.
 * - Thêm lịch sử chỉnh sửa bình luận và bảng đánh dấu hữu ích.
 * - Bỏ nhật ký gợi ý tag (discussion_tag_assignments). Tag của bài vẫn nằm trong discussion_tags.
 * Migration chạy được cả khi TypeORM synchronize đã tạo bảng/xóa cột trước đó (môi trường phát triển).
 */
export class DiscussionOnly1792200000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    // 1. Bảng và cột mới cho bình luận.
    await q.query(
      `ALTER TABLE comments ADD COLUMN IF NOT EXISTS content_version integer NOT NULL DEFAULT 1`,
    );
    await q.query(`CREATE TABLE IF NOT EXISTS comment_revisions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      comment_id uuid NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
      content_version integer NOT NULL, content text NOT NULL, edited_by uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (comment_id, content_version))`);
    await q.query(`CREATE TABLE IF NOT EXISTS comment_helpful_marks (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      comment_id uuid NOT NULL, discussion_id uuid NOT NULL REFERENCES discussions(id) ON DELETE CASCADE,
      marker_id uuid NOT NULL, marker_role varchar(20) NOT NULL CHECK (marker_role IN ('author', 'teacher')),
      comment_version integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz,
      UNIQUE (comment_id, marker_id))`);
    await q.query(
      `CREATE INDEX IF NOT EXISTS comment_helpful_marks_discussion ON comment_helpful_marks(discussion_id)`,
    );

    // 2. Lời giải cũ thành lượt đánh dấu hữu ích của tác giả bài (bảng mới chưa có trigger).
    if (await q.hasTable('answer_acceptances'))
      await q.query(`INSERT INTO comment_helpful_marks (comment_id, discussion_id, marker_id, marker_role, comment_version, created_at)
        SELECT h.answer_id, h.discussion_id, h.accepted_by, 'author', h.answer_version, h.accepted_at
        FROM answer_acceptances h JOIN discussions d ON d.id = h.discussion_id
        WHERE h.revoked_at IS NULL
        ON CONFLICT (comment_id, marker_id) DO NOTHING`);
    if (await q.hasColumn('discussions', 'accepted_comment_id'))
      await q.query(`INSERT INTO comment_helpful_marks (comment_id, discussion_id, marker_id, marker_role, comment_version)
        SELECT c.id, d.id, d.author_id, 'author', c.content_version
        FROM discussions d JOIN comments c ON c.id = d.accepted_comment_id
        WHERE c.author_id <> d.author_id
        ON CONFLICT (comment_id, marker_id) DO NOTHING`);

    // 3. Bỏ loại bài câu hỏi trên bảng discussions.
    await q.query(`ALTER TABLE discussions
      DROP COLUMN IF EXISTS post_type, DROP COLUMN IF EXISTS answer_count,
      DROP COLUMN IF EXISTS accepted_comment_id, DROP COLUMN IF EXISTS accepted_answer_id`);
    await q.query(`ALTER TABLE discussions ALTER COLUMN status DROP DEFAULT`);
    await q.query(`ALTER TABLE discussions ALTER COLUMN status TYPE varchar(20)
      USING (CASE WHEN status::text = 'closed' THEN 'closed' ELSE 'open' END)`);
    await q.query(
      `ALTER TABLE discussions ALTER COLUMN status SET DEFAULT 'open'`,
    );
    await q.query(
      'DROP TYPE IF EXISTS discussions_post_type_enum, discussions_status_enum',
    );

    await q.query(
      `UPDATE rooms SET posting_policy = CASE WHEN posting_policy = 'approved_contributors' THEN 'staff_only' ELSE 'anyone' END
       WHERE posting_policy NOT IN ('anyone', 'staff_only')`,
    );
    await q.query(`ALTER TABLE rooms
      DROP COLUMN IF EXISTS visibility, DROP COLUMN IF EXISTS membership_policy,
      DROP COLUMN IF EXISTS closure_at, DROP COLUMN IF EXISTS policy_locked`);
    await q.query(
      'DROP TABLE IF EXISTS room_notification_deliveries, room_lifecycle_schedules, room_memberships',
    );

    // 5. Câu trả lời cũ thành bình luận cấp 1, giữ nguyên id để lượt vote và báo cáo vẫn trỏ đúng.
    if (await q.hasTable('answers')) {
      await q.query(`INSERT INTO comments (id, discussion_id, author_id, content, parent_comment_id, is_anonymous,
          content_version, upvote_count, downvote_count, moderation_status, visibility, created_at, updated_at, deleted_at)
        SELECT a.id, a.discussion_id, a.author_id, a.content, NULL, a.is_anonymous,
          a.content_version, a.upvote_count, a.downvote_count, a.moderation_status, a.visibility,
          a.created_at, a.updated_at, a.deleted_at
        FROM answers a JOIN discussions d ON d.id = a.discussion_id
        ON CONFLICT (id) DO NOTHING`);
      if (await q.hasTable('answer_revisions'))
        await q.query(`INSERT INTO comment_revisions (comment_id, content_version, content, edited_by, created_at)
          SELECT r.answer_id, r.content_version, r.content, r.edited_by, r.created_at
          FROM answer_revisions r JOIN comments c ON c.id = r.answer_id
          ON CONFLICT (comment_id, content_version) DO NOTHING`);
      await q.query(`UPDATE discussions d SET comment_count = d.comment_count + n.count
        FROM (SELECT discussion_id, count(*)::int AS count FROM answers WHERE deleted_at IS NULL GROUP BY discussion_id) n
        WHERE n.discussion_id = d.id`);
      await q.query(
        `UPDATE votes SET target_type = 'comment' WHERE target_type = 'answer'`,
      );
      for (const table of [
        'content_reports',
        'moderation_cases',
        'moderation_audit_logs',
        'moderation_reviews',
      ])
        if (await q.hasTable(table))
          await q.query(
            `UPDATE ${table} SET entity_type = 'comment' WHERE entity_type = 'answer'`,
          );
    }
    // Phiên bản đầu của các bình luận chưa có lịch sử.
    await q.query(`INSERT INTO comment_revisions (comment_id, content_version, content, edited_by, created_at)
      SELECT c.id, c.content_version, c.content, c.author_id, c.updated_at FROM comments c
      WHERE NOT EXISTS (SELECT 1 FROM comment_revisions r WHERE r.comment_id = c.id)
      ON CONFLICT (comment_id, content_version) DO NOTHING`);

    // 6. Xóa các bảng của mô hình câu hỏi – câu trả lời.
    await q.query(`DROP TABLE IF EXISTS academic_disputes, answer_reviews, answer_acceptances,
      answer_revisions, answers CASCADE`);
    await q.query('DROP TABLE IF EXISTS discussion_tag_assignments');
  }

  async down(): Promise<void> {
    throw new Error(
      'Không hỗ trợ khôi phục: dữ liệu câu trả lời đã được gộp vào bình luận. Hãy khôi phục từ bản sao lưu.',
    );
  }
}
