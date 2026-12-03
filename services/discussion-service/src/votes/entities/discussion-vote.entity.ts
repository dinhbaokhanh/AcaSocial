import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { VoteType } from '../../domain/discussion.constants';
import { Discussion } from '../../discussions/entities/discussion.entity';

/** ERD 1.12 — DiscussionVote: mỗi người dùng có tối đa một lượt bình chọn cho mỗi bài viết. */
@Entity('DiscussionVote')
@Unique('UQ_DiscussionVote_user_id_discussion_id', ['userId', 'discussionId'])
export class DiscussionVote {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_DiscussionVote' })
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'vote_type', type: 'varchar', length: 20 })
  voteType: VoteType;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'discussion_id', type: 'uuid' })
  discussionId: string;

  @ManyToOne(() => Discussion, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'discussion_id', foreignKeyConstraintName: 'FK_DiscussionVote_discussion_id' })
  discussion?: Discussion;
}
