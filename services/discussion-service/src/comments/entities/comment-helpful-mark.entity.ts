import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { HelpfulMarkerRole } from '../../domain/discussion.constants';
import { Comment } from './comment.entity';

/**
 * ERD 1.12 — CommentHelpfulMark: lượt đánh dấu bình luận hữu ích của tác giả bài viết hoặc giảng viên.
 * Mỗi người đánh dấu (marker_id) có một bản ghi cho mỗi bình luận; gỡ đánh dấu thì ghi revoked_at.
 * comment_version là phiên bản bình luận tại thời điểm đánh dấu.
 */
@Entity('CommentHelpfulMark')
@Unique('UQ_CommentHelpfulMark_comment_id_marker_id', ['commentId', 'markerId'])
export class CommentHelpfulMark {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_CommentHelpfulMark' })
  id: string;

  @Column({ name: 'marker_id', type: 'uuid' })
  markerId: string;

  @Column({ name: 'marker_role', type: 'varchar', length: 20 })
  markerRole: HelpfulMarkerRole;

  @Column({ name: 'comment_version', type: 'int' })
  commentVersion: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @Column({ name: 'comment_id', type: 'uuid' })
  commentId: string;

  @ManyToOne(() => Comment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'comment_id', foreignKeyConstraintName: 'FK_CommentHelpfulMark_comment_id' })
  comment?: Comment;
}
