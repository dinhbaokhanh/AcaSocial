import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { VoteType } from '../../domain/discussion.constants';
import { Comment } from '../../comments/entities/comment.entity';

/** ERD 1.11 — CommentVote: mỗi người dùng có tối đa một lượt bình chọn cho mỗi bình luận. */
@Entity('CommentVote')
@Unique('UQ_CommentVote_user_id_comment_id', ['userId', 'commentId'])
export class CommentVote {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_CommentVote' })
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'vote_type', type: 'varchar', length: 20 })
  voteType: VoteType;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'comment_id', type: 'uuid' })
  commentId: string;

  @ManyToOne(() => Comment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'comment_id', foreignKeyConstraintName: 'FK_CommentVote_comment_id' })
  comment?: Comment;
}
