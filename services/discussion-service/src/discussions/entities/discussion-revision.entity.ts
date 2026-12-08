import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { RevisionType } from '../../domain/discussion.constants';
import { Discussion } from './discussion.entity';

/** ERD 1.6 — DiscussionRevision: lịch sử phiên bản nội dung bài viết. */
@Entity('DiscussionRevision')
@Unique('UQ_DiscussionRevision_discussion_id_content_version', ['discussionId', 'contentVersion'])
export class DiscussionRevision {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_DiscussionRevision' })
  id: string;

  @Column({ name: 'content_version', type: 'int' })
  contentVersion: number;

  @Column({ type: 'varchar', length: 300 })
  title: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ name: 'revision_type', type: 'varchar', length: 20 })
  revisionType: RevisionType;

  @Column({ name: 'edited_by', type: 'uuid' })
  editedBy: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'discussion_id', type: 'uuid' })
  discussionId: string;

  @ManyToOne(() => Discussion, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'discussion_id', foreignKeyConstraintName: 'FK_DiscussionRevision_discussion_id' })
  discussion?: Discussion;
}
