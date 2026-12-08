import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { CreatingPolicy, ReviewPolicy } from '../../domain/room.constants';
import { DiscussionRoomConfig } from './discussion-room-config.entity';

/** ERD 1.3 — DiscussionRoomConfigAudit: lịch sử thay đổi chính sách của phòng. */
@Entity('DiscussionRoomConfigAudit')
@Index('IDX_DiscussionRoomConfigAudit_discussion_room_config_id_created_at', ['discussionRoomConfigId', 'createdAt'])
export class DiscussionRoomConfigAudit {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_DiscussionRoomConfigAudit' })
  id: string;

  @Column({ name: 'old_creating_policy', type: 'varchar', length: 160 })
  oldCreatingPolicy: CreatingPolicy;

  @Column({ name: 'old_review_policy', type: 'varchar', length: 160 })
  oldReviewPolicy: ReviewPolicy;

  @Column({ name: 'new_creating_policy', type: 'varchar', length: 160 })
  newCreatingPolicy: CreatingPolicy;

  @Column({ name: 'new_review_policy', type: 'varchar', length: 160 })
  newReviewPolicy: ReviewPolicy;

  @Column({ name: 'changed_by', type: 'uuid' })
  changedBy: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'discussion_room_config_id', type: 'uuid' })
  discussionRoomConfigId: string;

  @ManyToOne(() => DiscussionRoomConfig, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'discussion_room_config_id',
    foreignKeyConstraintName: 'FK_DiscussionRoomConfigAudit_discussion_room_config_id',
  })
  discussionRoomConfig?: DiscussionRoomConfig;
}
