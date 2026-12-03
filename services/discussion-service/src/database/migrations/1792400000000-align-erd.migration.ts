import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Đồng bộ discussion_db với ERD Discussion Service (18 bảng, tên bảng PascalCase, cột snake_case).
 *
 * Cách làm: tạo bảng mới với cấu trúc đúng ERD, chép dữ liệu từ bảng cũ, gắn khóa ngoại rồi xóa bảng cũ.
 * Không ALTER từng cột vì DB phát triển có thể đã bị TypeORM synchronize sửa khác với chuỗi migration.
 *
 * Giá trị trạng thái được viết trực tiếp trong migration (không import hằng số từ src/domain):
 * migration là ảnh chụp cố định, hằng số đổi về sau không được làm thay đổi lịch sử.
 *
 * Chuyển đổi dữ liệu đáng chú ý:
 * - rooms.posting_policy/review_policy chuyển sang DiscussionRoomConfig (creating_policy/review_policy).
 * - discussions.visibility (visible/held/hidden) gộp vào moderation_status (pending/approved/held/hidden);
 *   visibility mới là boolean suy ra từ moderation_status.
 * - discussions.pending_revision (jsonb nội dung nháp) thành boolean; nội dung nháp nằm ở DiscussionRevision
 *   với revision_type = 'pending', tag nháp thành DiscussionTagAssignment trạng thái 'suggested'.
 * - Bài viết chưa có phòng được chuyển vào một phòng lưu trữ tạo riêng (discussion_room_id bắt buộc).
 * - Bình luận bị ẩn bởi kiểm duyệt trở thành bình luận đã xóa (bình luận chỉ còn xóa tay).
 * - votes tách thành DiscussionVote và CommentVote; discussion_tags thành DiscussionTagAssignment.
 * - content_reports.reason_code được giữ trong details dưới dạng tiền tố "[reason] ".
 * - ModerationReview cũ không thuộc hồ sơ nào được gắn vào một hồ sơ đã xử lý tạo mới.
 * - ai_moderation_jobs.result (jsonb) chỉ giữ hành động đề xuất; bản đầy đủ vẫn ở ai_inference_runs.
 *
 * Bảng hạ tầng ngoài ERD được giữ: discussion_outbox, anonymous_aliases, ai_inference_runs,
 * catalog_audits, room_policy_audits. Bảng room_rules (nội dung nghiệp vụ không có trong ERD) bị xóa.
 */
export class AlignErd1792400000000 implements MigrationInterface {
  name = 'AlignErd1792400000000';

  async up(q: QueryRunner): Promise<void> {
    await this.createTables(q);
    await this.copyData(q);
    await this.addConstraints(q);
    await this.dropLegacy(q);
  }

  private async createTables(q: QueryRunner) {
    const uuidPk = (table: string) =>
      `"id" uuid NOT NULL DEFAULT gen_random_uuid(), CONSTRAINT "PK_${table}" PRIMARY KEY ("id")`;
    await q.query(`CREATE TABLE "DiscussionRoom" (${uuidPk('DiscussionRoom')},
      "name" varchar(200) NOT NULL, "description" text NOT NULL DEFAULT '',
      "room_type" varchar(20) NOT NULL, "status" varchar(20) NOT NULL DEFAULT 'active',
      "created_by" uuid NOT NULL, "start_at" timestamptz, "end_at" timestamptz,
      "created_at" timestamptz NOT NULL DEFAULT now(), "updated_at" timestamptz NOT NULL DEFAULT now(),
      "parent_discussion_room_id" uuid)`);
    await q.query(`CREATE TABLE "DiscussionRoomConfig" (${uuidPk('DiscussionRoomConfig')},
      "creating_policy" varchar(160) NOT NULL DEFAULT 'anyone',
      "review_policy" varchar(160) NOT NULL DEFAULT 'direct',
      "discussion_room_id" uuid NOT NULL)`);
    await q.query(`CREATE TABLE "RoomAcademicBinding" (${uuidPk('RoomAcademicBinding')},
      "major_id" uuid NOT NULL, "major_course_id" uuid, "discussion_room_id" uuid NOT NULL,
      CONSTRAINT "UQ_RoomAcademicBinding_discussion_room_id" UNIQUE ("discussion_room_id"))`);
    await q.query(`CREATE TABLE "Discussion" (${uuidPk('Discussion')},
      "major_id" uuid, "author_id" uuid, "major_course_id" uuid,
      "title" varchar(300) NOT NULL, "content" text NOT NULL,
      "status" varchar(20) NOT NULL DEFAULT 'open',
      "pending_revision" boolean NOT NULL DEFAULT false,
      "is_anonymous" boolean NOT NULL DEFAULT false,
      "upvote_count" integer NOT NULL DEFAULT 0, "downvote_count" integer NOT NULL DEFAULT 0,
      "moderation_status" varchar(20) NOT NULL DEFAULT 'pending', "moderation_note" text,
      "visibility" boolean NOT NULL DEFAULT true,
      "created_at" timestamptz NOT NULL DEFAULT now(), "updated_at" timestamptz NOT NULL DEFAULT now(),
      "deleted_at" timestamptz,
      "comment_count" integer NOT NULL DEFAULT 0, "view_count" integer NOT NULL DEFAULT 0,
      "content_version" integer NOT NULL DEFAULT 1,
      "comments_locked" boolean NOT NULL DEFAULT false, "comments_locked_at" timestamptz,
      "comment_lock_by" uuid, "comments_lock_reason" text,
      "discussion_room_id" uuid NOT NULL)`);
    await q.query(`CREATE TABLE "DiscussionRevision" (${uuidPk('DiscussionRevision')},
      "content_version" integer NOT NULL, "title" varchar(300) NOT NULL, "content" text NOT NULL,
      "revision_type" varchar(20) NOT NULL, "edited_by" uuid NOT NULL,
      "created_at" timestamptz NOT NULL DEFAULT now(), "discussion_id" uuid NOT NULL,
      CONSTRAINT "UQ_DiscussionRevision_discussion_id_content_version" UNIQUE ("discussion_id", "content_version"))`);
    await q.query(`CREATE TABLE "Comment" (${uuidPk('Comment')},
      "author_id" uuid NOT NULL, "content" text NOT NULL, "content_version" integer NOT NULL DEFAULT 1,
      "is_anonymous" boolean NOT NULL DEFAULT false,
      "upvote_count" integer NOT NULL DEFAULT 0, "downvote_count" integer NOT NULL DEFAULT 0,
      "created_at" timestamptz NOT NULL DEFAULT now(), "updated_at" timestamptz NOT NULL DEFAULT now(),
      "deleted_at" timestamptz, "parent_comment_id" uuid, "discussion_id" uuid NOT NULL)`);
    await q.query(`CREATE TABLE "CommentRevision" (${uuidPk('CommentRevision')},
      "content_version" integer NOT NULL, "content" text NOT NULL, "edited_by" uuid NOT NULL,
      "created_at" timestamptz NOT NULL DEFAULT now(), "comment_id" uuid NOT NULL,
      CONSTRAINT "UQ_CommentRevision_comment_id_content_version" UNIQUE ("comment_id", "content_version"))`);
    await q.query(`CREATE TABLE "CommentHelpfulMark" (${uuidPk('CommentHelpfulMark')},
      "marker_id" uuid NOT NULL, "marker_role" varchar(20) NOT NULL, "comment_version" integer NOT NULL,
      "created_at" timestamptz NOT NULL DEFAULT now(), "revoked_at" timestamptz,
      "discussion_id" uuid NOT NULL, "comment_id" uuid NOT NULL,
      CONSTRAINT "UQ_CommentHelpfulMark_comment_id_marker_id" UNIQUE ("comment_id", "marker_id"))`);
    await q.query(`CREATE TABLE "DiscussionMedia" (${uuidPk('DiscussionMedia')},
      "media_id" uuid NOT NULL, "sort_order" integer NOT NULL DEFAULT 0, "discussion_id" uuid NOT NULL)`);
    await q.query(`CREATE TABLE "Tag" (${uuidPk('Tag')},
      "name" varchar(100) NOT NULL, "description" text, "usage_count" integer NOT NULL DEFAULT 0,
      "created_at" timestamptz NOT NULL DEFAULT now(), "updated_at" timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT "UQ_Tag_name" UNIQUE ("name"))`);
    await q.query(`CREATE TABLE "DiscussionTagAssignment" (${uuidPk('DiscussionTagAssignment')},
      "topic_id" uuid, "content_version" integer NOT NULL,
      "source" varchar(20) NOT NULL, "status" varchar(20) NOT NULL, "reviewed_by" uuid,
      "created_at" timestamptz NOT NULL DEFAULT now(), "parent_assignment_id" uuid,
      "discussion_id" uuid NOT NULL, "tag_id" uuid NOT NULL)`);
    for (const [table, target] of [['DiscussionVote', 'discussion_id'], ['CommentVote', 'comment_id']])
      await q.query(`CREATE TABLE "${table}" (${uuidPk(table)},
        "user_id" uuid NOT NULL, "vote_type" varchar(20) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(), "${target}" uuid NOT NULL,
        CONSTRAINT "UQ_${table}_user_id_${target}" UNIQUE ("user_id", "${target}"))`);
    await q.query(`CREATE TABLE "ModerationCase" (${uuidPk('ModerationCase')},
      "entity_id" uuid NOT NULL, "content_version" integer NOT NULL,
      "status" varchar(20) NOT NULL DEFAULT 'open', "severity" varchar(20) NOT NULL DEFAULT 'medium',
      "report_count" integer NOT NULL DEFAULT 0, "assigned_to" uuid,
      "claimed_at" timestamptz, "resolved_at" timestamptz,
      "created_at" timestamptz NOT NULL DEFAULT now(), "updated_at" timestamptz NOT NULL DEFAULT now(),
      "discussion_id" uuid NOT NULL)`);
    await q.query(`CREATE TABLE "AIModerationJob" (${uuidPk('AIModerationJob')},
      "case_id" uuid NOT NULL, "content_version" integer NOT NULL, "policy_version" varchar(100) NOT NULL,
      "title" varchar(300) NOT NULL, "content" text NOT NULL,
      "state" varchar(20) NOT NULL DEFAULT 'pending', "available_at" timestamptz NOT NULL DEFAULT now(),
      "attemps" integer NOT NULL DEFAULT 0, "lease_until" timestamptz,
      "result" varchar(255), "error_code" varchar(100),
      "created_at" timestamptz NOT NULL DEFAULT now(), "moderation_case_id" uuid NOT NULL,
      CONSTRAINT "UQ_AIModerationJob_case_id_content_version_policy_version"
        UNIQUE ("case_id", "content_version", "policy_version"))`);
    await q.query(`CREATE TABLE "ContentReport" (${uuidPk('ContentReport')},
      "entity_id" uuid NOT NULL, "reporter_id" uuid NOT NULL, "content_version" integer NOT NULL,
      "details" text NOT NULL DEFAULT '', "status" varchar(20) NOT NULL DEFAULT 'open',
      "created_at" timestamptz NOT NULL DEFAULT now(), "moderation_case_id" uuid NOT NULL,
      CONSTRAINT "UQ_ContentReport_entity_id_reporter_id_content_version"
        UNIQUE ("entity_id", "reporter_id", "content_version"))`);
    await q.query(`CREATE TABLE "ModerationReview" (${uuidPk('ModerationReview')},
      "entity_id" uuid NOT NULL, "content_version" integer NOT NULL, "decision" varchar(20) NOT NULL,
      "note" text NOT NULL DEFAULT '', "reviewer_id" uuid NOT NULL,
      "created_at" timestamptz NOT NULL DEFAULT now(), "moderation_case_id" uuid NOT NULL)`);
    await q.query(`CREATE TABLE "ModerationAuditLog" (${uuidPk('ModerationAuditLog')},
      "entity_id" uuid NOT NULL, "action" varchar(40) NOT NULL, "actor_id" uuid NOT NULL,
      "note" text NOT NULL DEFAULT '', "created_at" timestamptz NOT NULL DEFAULT now(),
      "moderation_case_id" uuid NOT NULL)`);
  }

  private async copyData(q: QueryRunner) {
    const has = (table: string) => q.hasTable(table);

    if (await has('rooms')) {
      await q.query(`INSERT INTO "DiscussionRoom" (id, name, description, room_type, status, created_by,
          start_at, end_at, created_at, updated_at, parent_discussion_room_id)
        SELECT id, name, description, room_type, status, created_by, start_at, end_at,
          created_at, updated_at, parent_room_id FROM rooms`);
      await q.query(`INSERT INTO "DiscussionRoomConfig" (creating_policy, review_policy, discussion_room_id)
        SELECT CASE WHEN posting_policy = 'staff_only' THEN 'staff_only' ELSE 'anyone' END,
          CASE WHEN review_policy = 'approval' THEN 'approval' ELSE 'direct' END, id FROM rooms`);
    }
    if (await has('room_academic_bindings'))
      await q.query(`INSERT INTO "RoomAcademicBinding" (id, major_id, major_course_id, discussion_room_id)
        SELECT b.id, b.major_id, b.major_course_id, b.room_id FROM room_academic_bindings b
        JOIN "DiscussionRoom" r ON r.id = b.room_id`);

    if (!(await has('discussions'))) return;

    // Bài viết chưa có phòng (hoặc phòng không còn) được chuyển vào một phòng lưu trữ.
    const [{ orphans }] = await q.query(`SELECT count(*)::int AS orphans FROM discussions d
      WHERE d.room_id IS NULL OR NOT EXISTS (SELECT 1 FROM "DiscussionRoom" r WHERE r.id = d.room_id)`);
    let fallbackRoom: string | null = null;
    if (orphans > 0) {
      const [room] = await q.query(`INSERT INTO "DiscussionRoom" (name, description, room_type, status, created_by)
        VALUES ('Bài viết cũ', 'Bài viết được tạo trước khi bắt buộc chọn phòng thảo luận.', 'forum', 'archived',
          '00000000-0000-0000-0000-000000000000') RETURNING id`);
      fallbackRoom = room.id;
      await q.query(`INSERT INTO "DiscussionRoomConfig" (discussion_room_id) VALUES ($1)`, [fallbackRoom]);
    }

    await q.query(`INSERT INTO "Discussion" (id, major_id, author_id, major_course_id, title, content, status,
        pending_revision, is_anonymous, upvote_count, downvote_count, moderation_status, moderation_note,
        visibility, created_at, updated_at, deleted_at, comment_count, view_count, content_version,
        comments_locked, comments_locked_at, comment_lock_by, comments_lock_reason, discussion_room_id)
      SELECT d.id, d.major_id, d.author_id, d.major_course_id, d.title, d.content,
        CASE WHEN d.status::text = 'closed' THEN 'closed' ELSE 'open' END,
        d.pending_revision IS NOT NULL, d.is_anonymous, d.upvote_count, d.downvote_count, s.status,
        NULLIF(d.moderation_note, ''), s.status IN ('pending', 'approved'),
        d.created_at, d.updated_at, d.deleted_at, d.comment_count, d.view_count, d.content_version,
        d.comments_locked, d.comments_locked_at, d.comments_locked_by, d.comments_lock_reason,
        COALESCE(r.id, $1::uuid)
      FROM discussions d
      LEFT JOIN "DiscussionRoom" r ON r.id = d.room_id
      CROSS JOIN LATERAL (SELECT CASE
        WHEN d.visibility = 'hidden' OR d.moderation_status = 'hidden' THEN 'hidden'
        WHEN d.visibility = 'held' THEN 'held'
        WHEN d.moderation_status = 'approved' THEN 'approved'
        ELSE 'pending' END AS status) s`, [fallbackRoom]);

    if (await has('discussion_revisions'))
      await q.query(`INSERT INTO "DiscussionRevision" (id, content_version, title, content, revision_type,
          edited_by, created_at, discussion_id)
        SELECT v.id, v.content_version, v.title, v.content,
          CASE WHEN d.pending_revision AND v.content_version = d.content_version THEN 'pending' ELSE 'published' END,
          v.edited_by, v.created_at, v.discussion_id
        FROM discussion_revisions v JOIN "Discussion" d ON d.id = v.discussion_id`);
    // Bản nháp chưa có dòng lịch sử thì lấy từ jsonb cũ.
    await q.query(`INSERT INTO "DiscussionRevision" (content_version, title, content, revision_type, edited_by, created_at, discussion_id)
      SELECT d.content_version, COALESCE(d.pending_revision->>'title', d.title),
        COALESCE(d.pending_revision->>'content', d.content), 'pending', d.author_id, d.updated_at, d.id
      FROM discussions d WHERE d.pending_revision IS NOT NULL AND d.author_id IS NOT NULL
      ON CONFLICT (discussion_id, content_version) DO UPDATE SET revision_type = 'pending'`);
    // Phiên bản hiện tại chưa có lịch sử.
    await q.query(`INSERT INTO "DiscussionRevision" (content_version, title, content, revision_type, edited_by, created_at, discussion_id)
      SELECT d.content_version, d.title, d.content, 'published', d.author_id, d.updated_at, d.id
      FROM "Discussion" d WHERE NOT d.pending_revision AND d.author_id IS NOT NULL
      ON CONFLICT (discussion_id, content_version) DO NOTHING`);

    if (await has('discussion_media'))
      await q.query(`INSERT INTO "DiscussionMedia" (id, media_id, sort_order, discussion_id)
        SELECT m.id, m.media_id, m.sort_order, m.discussion_id FROM discussion_media m
        JOIN "Discussion" d ON d.id = m.discussion_id`);

    if (await has('comments')) {
      await q.query(`INSERT INTO "Comment" (id, author_id, content, content_version, is_anonymous, upvote_count,
          downvote_count, created_at, updated_at, deleted_at, parent_comment_id, discussion_id)
        SELECT c.id, c.author_id, c.content, c.content_version, c.is_anonymous, c.upvote_count, c.downvote_count,
          c.created_at, c.updated_at,
          COALESCE(c.deleted_at, CASE WHEN c.visibility <> 'visible' OR c.moderation_status = 'hidden'
            THEN c.updated_at END),
          c.parent_comment_id, c.discussion_id
        FROM comments c JOIN "Discussion" d ON d.id = c.discussion_id`);
      await q.query(`UPDATE "Comment" c SET parent_comment_id = NULL WHERE parent_comment_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM "Comment" p WHERE p.id = c.parent_comment_id)`);
    }
    if (await has('comment_revisions'))
      await q.query(`INSERT INTO "CommentRevision" (id, content_version, content, edited_by, created_at, comment_id)
        SELECT v.id, v.content_version, v.content, v.edited_by, v.created_at, v.comment_id
        FROM comment_revisions v JOIN "Comment" c ON c.id = v.comment_id`);
    if (await has('comment_helpful_marks'))
      await q.query(`INSERT INTO "CommentHelpfulMark" (id, marker_id, marker_role, comment_version, created_at,
          revoked_at, discussion_id, comment_id)
        SELECT h.id, h.marker_id, h.marker_role, h.comment_version, h.created_at, h.revoked_at, c.discussion_id, c.id
        FROM comment_helpful_marks h JOIN "Comment" c ON c.id = h.comment_id`);

    if (await has('tags')) {
      await q.query(`INSERT INTO "Tag" (id, name, description, usage_count, created_at, updated_at)
        SELECT id, name, description, usage_count, created_at, updated_at FROM tags`);
      if (await has('discussion_tags'))
        // Tag đã gộp được thay bằng tag đích.
        await q.query(`INSERT INTO "DiscussionTagAssignment" (content_version, source, status, created_at, discussion_id, tag_id)
          SELECT DISTINCT COALESCE((SELECT max(v.content_version) FROM "DiscussionRevision" v
              WHERE v.discussion_id = d.id AND v.revision_type = 'published'), d.content_version),
            'user', 'assigned', d.created_at, d.id, COALESCE(t.merged_into_tag_id, t.id)
          FROM discussion_tags dt JOIN "Discussion" d ON d.id = dt.discussion_id JOIN tags t ON t.id = dt.tag_id
          WHERE COALESCE(t.merged_into_tag_id, t.id) IN (SELECT id FROM "Tag")`);
      await q.query(`INSERT INTO "DiscussionTagAssignment" (content_version, source, status, created_at, discussion_id, tag_id)
        SELECT DISTINCT d.content_version, 'user', 'suggested', d.updated_at, d.id, (tag_id.value)::uuid
        FROM discussions d CROSS JOIN LATERAL jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(d.pending_revision->'tagIds') = 'array' THEN d.pending_revision->'tagIds' ELSE '[]'::jsonb END
        ) AS tag_id(value)
        WHERE (tag_id.value)::uuid IN (SELECT id FROM "Tag")`);
      await q.query(`UPDATE "Tag" t SET usage_count = (SELECT count(*) FROM "DiscussionTagAssignment" a
        JOIN "Discussion" d ON d.id = a.discussion_id
        WHERE a.tag_id = t.id AND a.status IN ('assigned', 'accepted') AND d.deleted_at IS NULL)`);
    }

    if (await has('votes')) {
      await q.query(`INSERT INTO "DiscussionVote" (id, user_id, vote_type, created_at, discussion_id)
        SELECT v.id, v.user_id, v.vote_type::text, v.created_at, v.target_id FROM votes v
        JOIN "Discussion" d ON d.id = v.target_id WHERE v.target_type::text = 'discussion'`);
      await q.query(`INSERT INTO "CommentVote" (id, user_id, vote_type, created_at, comment_id)
        SELECT v.id, v.user_id, v.vote_type::text, v.created_at, v.target_id FROM votes v
        JOIN "Comment" c ON c.id = v.target_id WHERE v.target_type::text = 'comment'`);
    }

    if (await has('moderation_cases'))
      await q.query(`INSERT INTO "ModerationCase" (id, entity_id, content_version, status, severity, report_count,
          assigned_to, claimed_at, resolved_at, created_at, updated_at, discussion_id)
        SELECT mc.id, mc.entity_id, mc.content_version, mc.status, mc.severity, mc.report_count, mc.assigned_to,
          mc.claimed_at, mc.resolved_at, mc.created_at, mc.updated_at, COALESCE(d.id, c.discussion_id)
        FROM moderation_cases mc
        LEFT JOIN "Discussion" d ON mc.entity_type = 'discussion' AND d.id = mc.entity_id
        LEFT JOIN "Comment" c ON mc.entity_type = 'comment' AND c.id = mc.entity_id
        WHERE COALESCE(d.id, c.discussion_id) IS NOT NULL`);
    if (await has('ai_moderation_jobs'))
      await q.query(`INSERT INTO "AIModerationJob" (id, case_id, content_version, policy_version, title, content,
          state, available_at, attemps, lease_until, result, error_code, created_at, moderation_case_id)
        SELECT j.id, j.case_id, j.content_version, j.policy_version, j.title, j.content,
          CASE WHEN j.state IN ('pending', 'processing', 'succeeded', 'failed') THEN j.state ELSE 'failed' END,
          j.available_at, j.attempts, j.lease_until, left(j.result->>'recommendedAction', 255),
          CASE WHEN j.state = 'stale' THEN 'STALE' ELSE j.error_code END, j.created_at, j.case_id
        FROM ai_moderation_jobs j JOIN "ModerationCase" mc ON mc.id = j.case_id`);
    if (await has('content_reports'))
      await q.query(`INSERT INTO "ContentReport" (id, entity_id, reporter_id, content_version, details, status,
          created_at, moderation_case_id)
        SELECT r.id, r.entity_id, r.reporter_id, r.content_version,
          rtrim('[' || r.reason_code || '] ' || r.details), r.status, r.created_at, r.case_id
        FROM content_reports r JOIN "ModerationCase" mc ON mc.id = r.case_id`);
    if (await has('moderation_reviews')) {
      // Lượt duyệt thủ công trước đây không cần hồ sơ: tạo hồ sơ đã xử lý cho từng phiên bản nội dung.
      await q.query(`INSERT INTO "ModerationCase" (entity_id, content_version, status, report_count, resolved_at,
          created_at, updated_at, discussion_id)
        SELECT r.entity_id, r.content_version, 'resolved', 0, max(r.created_at), min(r.created_at), max(r.created_at), r.entity_id
        FROM moderation_reviews r JOIN "Discussion" d ON d.id = r.entity_id
        WHERE r.entity_type = 'discussion' AND NOT EXISTS (SELECT 1 FROM "ModerationCase" mc
          WHERE mc.entity_id = r.entity_id AND mc.content_version = r.content_version)
        GROUP BY r.entity_id, r.content_version`);
      await q.query(`INSERT INTO "ModerationReview" (id, entity_id, content_version, decision, note, reviewer_id,
          created_at, moderation_case_id)
        SELECT r.id, r.entity_id, r.content_version, r.decision, r.note, r.reviewer_id, r.created_at, mc.id
        FROM moderation_reviews r CROSS JOIN LATERAL (SELECT id FROM "ModerationCase" x
          WHERE x.entity_id = r.entity_id AND x.content_version = r.content_version
          ORDER BY x.created_at DESC LIMIT 1) mc
        WHERE r.entity_type = 'discussion'`);
    }
    if (await has('moderation_audit_logs'))
      await q.query(`INSERT INTO "ModerationAuditLog" (id, entity_id, action, actor_id, note, created_at, moderation_case_id)
        SELECT l.id, l.entity_id, l.action, l.actor_id, l.note, l.created_at, l.case_id
        FROM moderation_audit_logs l JOIN "ModerationCase" mc ON mc.id = l.case_id`);
  }

  private async addConstraints(q: QueryRunner) {
    const fk = (table: string, column: string, target: string, onDelete: string) =>
      q.query(`ALTER TABLE "${table}" ADD CONSTRAINT "FK_${table}_${column}" FOREIGN KEY ("${column}")
        REFERENCES "${target}"("id") ON DELETE ${onDelete} ON UPDATE NO ACTION`);
    const index = (table: string, columns: string[]) =>
      q.query(`CREATE INDEX "IDX_${table}_${columns.join('_')}" ON "${table}" (${columns.map((c) => `"${c}"`).join(', ')})`);

    await fk('DiscussionRoom', 'parent_discussion_room_id', 'DiscussionRoom', 'RESTRICT');
    await fk('DiscussionRoomConfig', 'discussion_room_id', 'DiscussionRoom', 'CASCADE');
    await fk('RoomAcademicBinding', 'discussion_room_id', 'DiscussionRoom', 'CASCADE');
    await fk('Discussion', 'discussion_room_id', 'DiscussionRoom', 'RESTRICT');
    await fk('DiscussionRevision', 'discussion_id', 'Discussion', 'CASCADE');
    await fk('Comment', 'parent_comment_id', 'Comment', 'CASCADE');
    await fk('Comment', 'discussion_id', 'Discussion', 'CASCADE');
    await fk('CommentRevision', 'comment_id', 'Comment', 'CASCADE');
    await fk('CommentHelpfulMark', 'discussion_id', 'Discussion', 'CASCADE');
    await fk('CommentHelpfulMark', 'comment_id', 'Comment', 'CASCADE');
    await fk('DiscussionMedia', 'discussion_id', 'Discussion', 'CASCADE');
    await fk('DiscussionTagAssignment', 'parent_assignment_id', 'DiscussionTagAssignment', 'SET NULL');
    await fk('DiscussionTagAssignment', 'discussion_id', 'Discussion', 'CASCADE');
    await fk('DiscussionTagAssignment', 'tag_id', 'Tag', 'RESTRICT');
    await fk('DiscussionVote', 'discussion_id', 'Discussion', 'CASCADE');
    await fk('CommentVote', 'comment_id', 'Comment', 'CASCADE');
    await fk('ModerationCase', 'discussion_id', 'Discussion', 'CASCADE');
    await fk('AIModerationJob', 'moderation_case_id', 'ModerationCase', 'CASCADE');
    await fk('ContentReport', 'moderation_case_id', 'ModerationCase', 'CASCADE');
    await fk('ModerationReview', 'moderation_case_id', 'ModerationCase', 'CASCADE');
    await fk('ModerationAuditLog', 'moderation_case_id', 'ModerationCase', 'CASCADE');

    await index('DiscussionRoomConfig', ['discussion_room_id']);
    await index('Discussion', ['discussion_room_id']);
    await index('CommentHelpfulMark', ['discussion_id']);
    await index('DiscussionTagAssignment', ['discussion_id', 'tag_id']);
    await index('DiscussionTagAssignment', ['tag_id']);
    await index('ModerationCase', ['status', 'created_at']);
    await index('ModerationCase', ['discussion_id', 'content_version']);
    await index('AIModerationJob', ['state', 'available_at']);
    await index('ModerationReview', ['moderation_case_id']);
    await index('ModerationAuditLog', ['moderation_case_id', 'created_at']);
  }

  private async dropLegacy(q: QueryRunner) {
    await q.query(`DROP TABLE IF EXISTS ai_moderation_jobs, content_reports, moderation_reviews,
      moderation_audit_logs, moderation_cases, votes, discussion_tags, comment_helpful_marks, comment_revisions,
      comments, discussion_media, discussion_revisions, discussions, tags, room_rules, room_academic_bindings,
      rooms CASCADE`);
    await q.query('DROP TYPE IF EXISTS votes_target_type_enum, votes_vote_type_enum');
    // Bảng hạ tầng room_policy_audits trỏ sang bảng phòng mới.
    if (await q.hasTable('room_policy_audits')) {
      await q.query(`DELETE FROM room_policy_audits a WHERE NOT EXISTS (SELECT 1 FROM "DiscussionRoom" r WHERE r.id = a.room_id)`);
      await q.query(`ALTER TABLE room_policy_audits ADD CONSTRAINT "FK_room_policy_audits_room_id"
        FOREIGN KEY (room_id) REFERENCES "DiscussionRoom"(id) ON DELETE CASCADE`);
    }
  }

  async down(): Promise<void> {
    throw new Error('Không hỗ trợ khôi phục schema cũ: hãy khôi phục discussion_db từ bản sao lưu.');
  }
}
