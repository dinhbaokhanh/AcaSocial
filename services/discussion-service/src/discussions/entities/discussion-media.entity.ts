import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Discussion } from './discussion.entity';

/** ERD 1.9 — DiscussionMedia: tệp đính kèm; media_id là tham chiếu logic sang Media Service. */
@Entity('DiscussionMedia')
export class DiscussionMedia {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_DiscussionMedia' })
  id: string;

  @Column({ name: 'media_id', type: 'uuid' })
  mediaId: string;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @Column({ name: 'discussion_id', type: 'uuid' })
  discussionId: string;

  @ManyToOne(() => Discussion, (discussion) => discussion.media, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'discussion_id', foreignKeyConstraintName: 'FK_DiscussionMedia_discussion_id' })
  discussion?: Discussion;
}
