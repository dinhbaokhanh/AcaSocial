import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { TagAssignmentStatus, TagSource } from '../../domain/tag.constants';
import { Discussion } from '../../discussions/entities/discussion.entity';
import { Tag } from './tag.entity';

/**
 * ERD 1.11 — DiscussionTagAssignment: lượt gắn tag cho bài viết (người dùng chọn hoặc AI đề xuất).
 * topic_id là tham chiếu logic sang Academic Service. content_version là phiên bản bài viết
 * tại thời điểm gắn/đề xuất; tag đang có hiệu lực là các bản ghi có status thuộc
 * ACTIVE_TAG_ASSIGNMENT_STATUSES.
 */
@Entity('DiscussionTagAssignment')
@Index('IDX_DiscussionTagAssignment_discussion_id_tag_id', ['discussionId', 'tagId'])
@Index('IDX_DiscussionTagAssignment_tag_id', ['tagId'])
export class DiscussionTagAssignment {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_DiscussionTagAssignment' })
  id: string;

  @Column({ name: 'topic_id', type: 'uuid', nullable: true })
  topicId: string | null;

  @Column({ name: 'content_version', type: 'int' })
  contentVersion: number;

  @Column({ type: 'varchar', length: 20 })
  source: TagSource;

  @Column({ type: 'varchar', length: 20 })
  status: TagAssignmentStatus;

  @Column({ name: 'reviewed_by', type: 'uuid', nullable: true })
  reviewedBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'parent_assignment_id', type: 'uuid', nullable: true })
  parentAssignmentId: string | null;

  @ManyToOne(() => DiscussionTagAssignment, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'parent_assignment_id', foreignKeyConstraintName: 'FK_DiscussionTagAssignment_parent_assignment_id' })
  parentAssignment?: DiscussionTagAssignment | null;

  @Column({ name: 'discussion_id', type: 'uuid' })
  discussionId: string;

  @ManyToOne(() => Discussion, (discussion) => discussion.tagAssignments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'discussion_id', foreignKeyConstraintName: 'FK_DiscussionTagAssignment_discussion_id' })
  discussion?: Discussion;

  @Column({ name: 'tag_id', type: 'uuid' })
  tagId: string;

  @ManyToOne(() => Tag, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tag_id', foreignKeyConstraintName: 'FK_DiscussionTagAssignment_tag_id' })
  tag?: Tag;
}
