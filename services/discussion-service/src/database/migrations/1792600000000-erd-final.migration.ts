import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Đồng bộ lược đồ Discussion Service với ERD.
 *
 * Migration là ảnh chụp cố định: chỉ dùng giá trị literal, không import hằng số của ứng dụng.
 */
export class ErdFinal1792600000000 implements MigrationInterface {
  name = 'ErdFinal1792600000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "DiscussionRoom" ADD COLUMN updated_by uuid');
    await q.query('UPDATE "DiscussionRoom" SET updated_by = created_by');
    await q.query('ALTER TABLE "DiscussionRoom" ALTER COLUMN updated_by SET NOT NULL');
    await q.query(`UPDATE "DiscussionRoom" SET room_type = 'forum' WHERE room_type = 'event'`);
    await q.query(`UPDATE "DiscussionRoom" SET status = 'active' WHERE status = 'draft'`);
    await q.query('ALTER TABLE "DiscussionRoom" DROP COLUMN start_at, DROP COLUMN end_at');

    // Mỗi phòng giữ bản ghi code cũ đang dùng (bản cuối theo thứ tự quét bảng).
    await q.query(`DELETE FROM "DiscussionRoomConfig" c USING "DiscussionRoomConfig" d
      WHERE c.discussion_room_id = d.discussion_room_id AND c.ctid < d.ctid`);
    await q.query('DROP INDEX IF EXISTS "IDX_DiscussionRoomConfig_discussion_room_id"');
    await q.query(`ALTER TABLE "DiscussionRoomConfig"
      ADD CONSTRAINT "UQ_DiscussionRoomConfig_discussion_room_id" UNIQUE (discussion_room_id)`);

    await q.query(`CREATE TABLE "DiscussionRoomConfigAudit" (
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      old_creating_policy varchar(160) NOT NULL,
      old_review_policy varchar(160) NOT NULL,
      new_creating_policy varchar(160) NOT NULL,
      new_review_policy varchar(160) NOT NULL,
      changed_by uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      discussion_room_config_id uuid NOT NULL,
      CONSTRAINT "PK_DiscussionRoomConfigAudit" PRIMARY KEY (id),
      CONSTRAINT "FK_DiscussionRoomConfigAudit_discussion_room_config_id"
        FOREIGN KEY (discussion_room_config_id) REFERENCES "DiscussionRoomConfig"(id) ON DELETE CASCADE)`);
    await q.query(`CREATE INDEX "IDX_DiscussionRoomConfigAudit_discussion_room_config_id_created_at"
      ON "DiscussionRoomConfigAudit" (discussion_room_config_id, created_at)`);
    if (await q.hasTable('room_policy_audits')) {
      // after chỉ chứa khóa đã đổi.
      await q.query(`INSERT INTO "DiscussionRoomConfigAudit" (id, old_creating_policy, old_review_policy,
          new_creating_policy, new_review_policy, changed_by, created_at, discussion_room_config_id)
        SELECT a.id, a.before->>'creatingPolicy', a.before->>'reviewPolicy',
          COALESCE(a.after->>'creatingPolicy', a.before->>'creatingPolicy'),
          COALESCE(a.after->>'reviewPolicy', a.before->>'reviewPolicy'),
          a.actor_id, a.created_at, c.id
        FROM room_policy_audits a JOIN "DiscussionRoomConfig" c ON c.discussion_room_id = a.room_id
        WHERE a.before ? 'creatingPolicy' AND a.before ? 'reviewPolicy'`);
      await q.query('DROP TABLE room_policy_audits');
    }

    const [{ count }] = await q.query('SELECT count(*)::int AS count FROM "Discussion" WHERE author_id IS NULL');
    if (count > 0)
      throw new Error(`${count} Discussion rows have NULL author_id; fix the data before running this migration`);
    await q.query('ALTER TABLE "Discussion" ALTER COLUMN author_id SET NOT NULL');
    await q.query(`ALTER TABLE "Discussion" DROP COLUMN comments_locked, DROP COLUMN comments_locked_at,
      DROP COLUMN comment_lock_by, DROP COLUMN comments_lock_reason`);

    await q.query('ALTER TABLE "AIModerationJob" DROP CONSTRAINT "UQ_AIModerationJob_case_id_content_version"');
    await q.query('ALTER TABLE "AIModerationJob" DROP COLUMN case_id');
    await q.query('ALTER TABLE "AIModerationJob" RENAME COLUMN state TO status');
    await q.query('ALTER TABLE "AIModerationJob" RENAME COLUMN attemps TO attempt');
    await q.query(`ALTER TABLE "AIModerationJob"
      ADD CONSTRAINT "UQ_AIModerationJob_moderation_case_id_content_version" UNIQUE (moderation_case_id, content_version)`);
    await q.query('ALTER INDEX "IDX_AIModerationJob_state_available_at" RENAME TO "IDX_AIModerationJob_status_available_at"');

    await q.query('ALTER TABLE "ModerationCase" DROP COLUMN entity_id, DROP COLUMN severity');

    await q.query('ALTER TABLE "ModerationAuditLog" RENAME TO "ModerationAudit"');
    await q.query('ALTER TABLE "ModerationAudit" RENAME CONSTRAINT "PK_ModerationAuditLog" TO "PK_ModerationAudit"');
    await q.query(`ALTER TABLE "ModerationAudit"
      RENAME CONSTRAINT "FK_ModerationAuditLog_moderation_case_id" TO "FK_ModerationAudit_moderation_case_id"`);
    await q.query(`ALTER INDEX "IDX_ModerationAuditLog_moderation_case_id_created_at"
      RENAME TO "IDX_ModerationAudit_moderation_case_id_created_at"`);

    await q.query('ALTER TABLE "CommentHelpfulMark" DROP CONSTRAINT "FK_CommentHelpfulMark_discussion_id"');
    await q.query('DROP INDEX IF EXISTS "IDX_CommentHelpfulMark_discussion_id"');
    await q.query('ALTER TABLE "CommentHelpfulMark" DROP COLUMN discussion_id');

    await q.query(`UPDATE "DiscussionTagAssignment" t SET status = 'rejected'
      FROM "Discussion" d
      WHERE d.id = t.discussion_id AND t.status = 'suggested' AND d.pending_revision = false`);
    await q.query(`ALTER TABLE "DiscussionTagAssignment"
      DROP CONSTRAINT IF EXISTS "FK_DiscussionTagAssignment_parent_assignment_id"`);
    await q.query(`ALTER TABLE "DiscussionTagAssignment" DROP COLUMN topic_id, DROP COLUMN content_version,
      DROP COLUMN reviewed_by, DROP COLUMN parent_assignment_id`);

    await q.query('DROP TABLE IF EXISTS room_lifecycle_schedules, room_notification_deliveries');
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "DiscussionTagAssignment" ADD COLUMN topic_id uuid,
      ADD COLUMN content_version integer NOT NULL DEFAULT 1, ADD COLUMN reviewed_by uuid,
      ADD COLUMN parent_assignment_id uuid`);
    await q.query(`ALTER TABLE "DiscussionTagAssignment" ADD CONSTRAINT "FK_DiscussionTagAssignment_parent_assignment_id"
      FOREIGN KEY (parent_assignment_id) REFERENCES "DiscussionTagAssignment"(id) ON DELETE SET NULL`);

    await q.query('ALTER TABLE "CommentHelpfulMark" ADD COLUMN discussion_id uuid');
    await q.query(`UPDATE "CommentHelpfulMark" h SET discussion_id = c.discussion_id
      FROM "Comment" c WHERE c.id = h.comment_id`);
    await q.query('ALTER TABLE "CommentHelpfulMark" ALTER COLUMN discussion_id SET NOT NULL');
    await q.query(`ALTER TABLE "CommentHelpfulMark" ADD CONSTRAINT "FK_CommentHelpfulMark_discussion_id"
      FOREIGN KEY (discussion_id) REFERENCES "Discussion"(id) ON DELETE CASCADE`);
    await q.query('CREATE INDEX "IDX_CommentHelpfulMark_discussion_id" ON "CommentHelpfulMark" (discussion_id)');

    await q.query(`ALTER INDEX "IDX_ModerationAudit_moderation_case_id_created_at"
      RENAME TO "IDX_ModerationAuditLog_moderation_case_id_created_at"`);
    await q.query(`ALTER TABLE "ModerationAudit"
      RENAME CONSTRAINT "FK_ModerationAudit_moderation_case_id" TO "FK_ModerationAuditLog_moderation_case_id"`);
    await q.query('ALTER TABLE "ModerationAudit" RENAME CONSTRAINT "PK_ModerationAudit" TO "PK_ModerationAuditLog"');
    await q.query('ALTER TABLE "ModerationAudit" RENAME TO "ModerationAuditLog"');

    await q.query(`ALTER TABLE "ModerationCase" ADD COLUMN entity_id uuid,
      ADD COLUMN severity varchar(20) NOT NULL DEFAULT 'medium'`);
    await q.query('UPDATE "ModerationCase" SET entity_id = discussion_id');
    await q.query('ALTER TABLE "ModerationCase" ALTER COLUMN entity_id SET NOT NULL');

    await q.query('ALTER INDEX "IDX_AIModerationJob_status_available_at" RENAME TO "IDX_AIModerationJob_state_available_at"');
    await q.query(`ALTER TABLE "AIModerationJob"
      DROP CONSTRAINT "UQ_AIModerationJob_moderation_case_id_content_version"`);
    await q.query('ALTER TABLE "AIModerationJob" RENAME COLUMN attempt TO attemps');
    await q.query('ALTER TABLE "AIModerationJob" RENAME COLUMN status TO state');
    await q.query('ALTER TABLE "AIModerationJob" ADD COLUMN case_id uuid');
    await q.query('UPDATE "AIModerationJob" SET case_id = moderation_case_id');
    await q.query('ALTER TABLE "AIModerationJob" ALTER COLUMN case_id SET NOT NULL');
    await q.query(`ALTER TABLE "AIModerationJob"
      ADD CONSTRAINT "UQ_AIModerationJob_case_id_content_version" UNIQUE (case_id, content_version)`);

    await q.query(`ALTER TABLE "Discussion" ADD COLUMN comments_locked boolean NOT NULL DEFAULT false,
      ADD COLUMN comments_locked_at timestamptz, ADD COLUMN comment_lock_by uuid, ADD COLUMN comments_lock_reason text`);
    await q.query('ALTER TABLE "Discussion" ALTER COLUMN author_id DROP NOT NULL');

    await q.query(`CREATE TABLE room_policy_audits (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      room_id uuid NOT NULL, actor_id uuid NOT NULL, member_id uuid, before jsonb NOT NULL, after jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT "FK_room_policy_audits_room_id" FOREIGN KEY (room_id) REFERENCES "DiscussionRoom"(id))`);
    await q.query(`INSERT INTO room_policy_audits (id, room_id, actor_id, before, after, created_at)
      SELECT a.id, c.discussion_room_id, a.changed_by,
        jsonb_build_object('creatingPolicy', a.old_creating_policy, 'reviewPolicy', a.old_review_policy),
        jsonb_build_object('creatingPolicy', a.new_creating_policy, 'reviewPolicy', a.new_review_policy),
        a.created_at
      FROM "DiscussionRoomConfigAudit" a JOIN "DiscussionRoomConfig" c ON c.id = a.discussion_room_config_id`);
    await q.query('DROP TABLE "DiscussionRoomConfigAudit"');

    await q.query(`ALTER TABLE "DiscussionRoomConfig" DROP CONSTRAINT "UQ_DiscussionRoomConfig_discussion_room_id"`);
    await q.query(`CREATE INDEX "IDX_DiscussionRoomConfig_discussion_room_id"
      ON "DiscussionRoomConfig" (discussion_room_id)`);

    await q.query('ALTER TABLE "DiscussionRoom" ADD COLUMN start_at timestamptz, ADD COLUMN end_at timestamptz');
    await q.query('ALTER TABLE "DiscussionRoom" DROP COLUMN updated_by');
  }
}
