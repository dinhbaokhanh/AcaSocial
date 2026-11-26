import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Đơn giản hóa mô hình diễn đàn:
 * - Bỏ thành viên room và lịch ngừng hoạt động room. Mọi room công khai với người đã đăng nhập;
 *   chính sách đăng bài chỉ còn "anyone" hoặc "staff_only".
 * - Bỏ loại bài câu hỏi: chỉ còn bài thảo luận. Câu trả lời cũ được chuyển thành bình luận cấp 1
 *   (giữ nguyên id), lời giải cũ được chuyển thành lượt "đánh dấu hữu ích" của tác giả bài viết.
 * - Thêm lịch sử chỉnh sửa bình luận và bảng đánh dấu hữu ích.
 * - Bỏ nhật ký gợi ý tag (discussion_tag_assignments). Tag của bài vẫn nằm trong discussion_tags.
 * - Cập nhật hàm tính điểm uy tín: upvote bình luận được tính điểm, thay "accepted" bằng
 *   "helpful_author" / "helpful_teacher".
 *
 * Thứ tự câu lệnh có chủ ý: các bảng có trigger điểm uy tín (DEFERRABLE) không được ALTER sau khi
 * đã có thao tác ghi trên chính bảng đó trong cùng giao dịch, nên mọi thay đổi cấu trúc chạy trước.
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
    // Khi synchronize đã xóa cột accepted_comment_id, lời giải cũ vẫn còn trong bảng ghi nhận của điểm uy tín.
    else if (await q.hasTable('reputation_legacy_acceptances'))
      await q.query(`INSERT INTO comment_helpful_marks (comment_id, discussion_id, marker_id, marker_role, comment_version, created_at)
        SELECT c.id, d.id, d.author_id, 'author', c.content_version, h.first_seen_at
        FROM reputation_legacy_acceptances h JOIN discussions d ON d.id = h.discussion_id JOIN comments c ON c.id = h.comment_id
        WHERE c.author_id <> d.author_id
        ON CONFLICT (comment_id, marker_id) DO NOTHING`);

    // 3. Bỏ loại bài câu hỏi trên bảng discussions.
    await q.query(`ALTER TABLE discussions
      DROP COLUMN IF EXISTS post_type, DROP COLUMN IF EXISTS answer_count,
      DROP COLUMN IF EXISTS accepted_comment_id, DROP COLUMN IF EXISTS accepted_answer_id`);
    await q.query(`ALTER TABLE discussions ALTER COLUMN status DROP DEFAULT`);
    await q.query(`ALTER TABLE discussions ALTER COLUMN status TYPE varchar(20)
      USING (CASE WHEN status::text = 'closed' THEN 'closed' ELSE 'open' END)`);
    await q.query(`ALTER TABLE discussions ALTER COLUMN status SET DEFAULT 'open'`);
    await q.query(
      'DROP TYPE IF EXISTS discussions_post_type_enum, discussions_status_enum',
    );

    // 4. Bỏ thành viên room và lịch ngừng hoạt động room.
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

    // 5. Hàm tính điểm uy tín theo mô hình mới và trigger cho bảng đánh dấu hữu ích.
    await q.query(REPUTATION_SNAPSHOT);
    await q.query(EMIT_REPUTATION_SNAPSHOT);
    await q.query('DROP TRIGGER IF EXISTS reputation_comment_helpful_marks ON comment_helpful_marks');
    await q.query(`CREATE CONSTRAINT TRIGGER reputation_comment_helpful_marks
      AFTER INSERT OR UPDATE OR DELETE ON comment_helpful_marks DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION emit_reputation_snapshot()`);

    // 6. Câu trả lời cũ thành bình luận cấp 1, giữ nguyên id để lượt vote và báo cáo vẫn trỏ đúng.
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
      await q.query(`UPDATE votes SET target_type = 'comment' WHERE target_type = 'answer'`);
      for (const table of ['content_reports', 'moderation_cases', 'moderation_audit_logs', 'moderation_reviews'])
        if (await q.hasTable(table))
          await q.query(`UPDATE ${table} SET entity_type = 'comment' WHERE entity_type = 'answer'`);
    }
    // Phiên bản đầu của các bình luận chưa có lịch sử.
    await q.query(`INSERT INTO comment_revisions (comment_id, content_version, content, edited_by, created_at)
      SELECT c.id, c.content_version, c.content, c.author_id, c.updated_at FROM comments c
      WHERE NOT EXISTS (SELECT 1 FROM comment_revisions r WHERE r.comment_id = c.id)
      ON CONFLICT (comment_id, content_version) DO NOTHING`);

    // 7. Xóa các bảng của mô hình câu hỏi – câu trả lời.
    await q.query(`DROP TABLE IF EXISTS academic_disputes, answer_reviews, answer_acceptances,
      answer_revisions, answers, reputation_legacy_acceptances CASCADE`);
    await q.query('DROP TABLE IF EXISTS discussion_tag_assignments');

    // 8. Phát lại ảnh chụp điểm uy tín cho các bài đã từng phát sinh điểm hoặc có lượt đánh dấu,
    //    để dịch vụ điểm uy tín nhận trạng thái mới (lời giải cũ chuyển thành lượt đánh dấu hữu ích).
    //    Ghi nhận phát hành trong giao dịch này nên trigger trì hoãn sẽ không phát trùng khi commit.
    await q.query(`DO $$
      DECLARE pid uuid; rev bigint; payload jsonb; eid uuid; j reputation_journal%ROWTYPE;
      BEGIN
        FOR pid IN SELECT discussion_id FROM reputation_aggregates
                   UNION SELECT discussion_id FROM comment_helpful_marks LOOP
          CONTINUE WHEN NOT EXISTS (SELECT 1 FROM discussions WHERE id = pid);
          INSERT INTO reputation_emissions(transaction_id, discussion_id) VALUES (txid_current(), pid) ON CONFLICT DO NOTHING;
          INSERT INTO reputation_aggregates(discussion_id, revision) VALUES (pid, 1)
            ON CONFLICT (discussion_id) DO UPDATE SET revision = reputation_aggregates.revision + 1 RETURNING revision INTO rev;
          payload := reputation_snapshot(pid) || jsonb_build_object('reputationRevision', rev, 'occurredAt', clock_timestamp());
          eid := gen_random_uuid();
          INSERT INTO reputation_journal(event_id, aggregate_id, revision, payload_text, payload_hash)
            VALUES (eid, pid, rev, payload::text, encode(digest(payload::text, 'sha256'), 'hex')) RETURNING * INTO j;
          INSERT INTO discussion_outbox(id, event_type, payload) VALUES (eid, 'reputation.content.changed', reputation_journal_manifest(j));
        END LOOP;
      END $$`);
  }

  async down(): Promise<void> {
    throw new Error(
      'Không hỗ trợ khôi phục: dữ liệu câu trả lời đã được gộp vào bình luận. Hãy khôi phục từ bản sao lưu.',
    );
  }
}

const REPUTATION_SNAPSHOT = `CREATE OR REPLACE FUNCTION reputation_snapshot(pid uuid) RETURNS jsonb LANGUAGE plpgsql AS $$
  DECLARE p discussions%ROWTYPE; rewards jsonb; started timestamptz; allowed boolean;
  BEGIN
    SELECT * INTO p FROM discussions WHERE id=pid;
    SELECT started_at INTO started FROM reputation_source_config WHERE id=true;
    IF p.id IS NULL THEN RETURN jsonb_build_object('schemaVersion',1,'aggregateId',pid,'rewards','[]'::jsonb); END IF;
    allowed := p.deleted_at IS NULL AND p.moderation_status='approved' AND p.visibility='visible' AND p.pending_revision IS NULL;
    SELECT coalesce(jsonb_agg(item ORDER BY item->>'key'),'[]'::jsonb) INTO rewards FROM (
      -- Upvote cho bài viết và cho bình luận trong bài.
      SELECT jsonb_build_object('key','vote:'||v.user_id||':'||v.target_type||':'||v.target_id,'category','upvote',
        'beneficiaryId',CASE WHEN v.target_type='discussion' THEN p.author_id ELSE c.author_id END,
        'actorId',v.user_id,'courseId',p.course_id,'occurredAt',v.created_at,
        'eligible',allowed AND v.vote_type='upvote' AND v.user_id<>CASE WHEN v.target_type='discussion' THEN p.author_id ELSE c.author_id END
          AND (v.target_type='discussion' OR (c.deleted_at IS NULL AND c.moderation_status='approved' AND c.visibility='visible'))) AS item
      FROM votes v LEFT JOIN comments c ON v.target_type='comment' AND c.id=v.target_id
      WHERE v.created_at>=started AND ((v.target_type='discussion' AND v.target_id=pid) OR (v.target_type='comment' AND c.discussion_id=pid))
      UNION ALL
      -- Lượt đánh dấu hữu ích còn hiệu lực, phân biệt tác giả bài viết và giảng viên.
      -- Chỉ được tính điểm khi lượt đánh dấu thuộc phiên bản hiện tại của bình luận:
      -- sửa nội dung sau khi được đánh dấu sẽ thu hồi điểm cho tới khi được đánh dấu lại.
      SELECT jsonb_build_object('key','helpful:'||h.marker_id||':'||c.id,
        'category',CASE WHEN h.marker_role='teacher' THEN 'helpful_teacher' ELSE 'helpful_author' END,
        'beneficiaryId',c.author_id,'actorId',h.marker_id,'courseId',p.course_id,'occurredAt',h.created_at,
        'eligible',allowed AND c.deleted_at IS NULL AND c.moderation_status='approved' AND c.visibility='visible'
          AND c.author_id<>h.marker_id AND h.comment_version=c.content_version)
      FROM comment_helpful_marks h JOIN comments c ON c.id=h.comment_id
      WHERE h.discussion_id=pid AND h.revoked_at IS NULL AND h.created_at>=started
      UNION ALL
      SELECT jsonb_build_object('key','publication:'||pid,'category','publication','beneficiaryId',p.author_id,'actorId',p.author_id,'courseId',p.course_id,'occurredAt',p.created_at,'eligible',allowed)
      WHERE p.created_at>=started
    ) r;
    RETURN jsonb_build_object('schemaVersion',1,'aggregateId',pid,'courseId',p.course_id,'rewards',rewards);
  END $$;`;

const EMIT_REPUTATION_SNAPSHOT = `CREATE OR REPLACE FUNCTION emit_reputation_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
  DECLARE rowdata jsonb; olddata jsonb; pid uuid; claimed uuid; rev bigint; payload jsonb; eid uuid; j reputation_journal%ROWTYPE;
  BEGIN
    IF TG_OP='DELETE' THEN rowdata:=to_jsonb(OLD); ELSE rowdata:=to_jsonb(NEW); END IF;
    IF TG_OP='UPDATE' THEN
      olddata:=to_jsonb(OLD);
      IF (rowdata-'view_count'-'upvote_count'-'downvote_count'-'comment_count'-'updated_at'-'ai_screening_status'-'ai_recommended_action')
        = (olddata-'view_count'-'upvote_count'-'downvote_count'-'comment_count'-'updated_at'-'ai_screening_status'-'ai_recommended_action') THEN RETURN NULL; END IF;
    END IF;
    IF TG_TABLE_NAME='discussions' THEN pid:=(rowdata->>'id')::uuid;
    ELSIF TG_TABLE_NAME='votes' THEN
      IF rowdata->>'target_type'='discussion' THEN pid:=(rowdata->>'target_id')::uuid;
      ELSIF rowdata->>'target_type'='comment' THEN SELECT discussion_id INTO pid FROM comments WHERE id=(rowdata->>'target_id')::uuid;
      ELSE RETURN NULL; END IF;
    ELSE pid:=(rowdata->>'discussion_id')::uuid; END IF;
    IF pid IS NULL THEN RETURN NULL; END IF;
    INSERT INTO reputation_emissions(transaction_id,discussion_id) VALUES(txid_current(),pid) ON CONFLICT DO NOTHING RETURNING discussion_id INTO claimed;
    IF claimed IS NULL THEN RETURN NULL; END IF;
    INSERT INTO reputation_aggregates(discussion_id,revision) VALUES(pid,1) ON CONFLICT(discussion_id) DO UPDATE SET revision=reputation_aggregates.revision+1 RETURNING revision INTO rev;
    payload:=reputation_snapshot(pid)||jsonb_build_object('reputationRevision',rev,'occurredAt',clock_timestamp());
    eid:=gen_random_uuid();
    INSERT INTO reputation_journal(event_id,aggregate_id,revision,payload_text,payload_hash)
      VALUES(eid,pid,rev,payload::text,encode(digest(payload::text,'sha256'),'hex')) RETURNING * INTO j;
    INSERT INTO discussion_outbox(id,event_type,payload) VALUES(eid,'reputation.content.changed',reputation_journal_manifest(j));
    RETURN NULL;
  END $$;`;
