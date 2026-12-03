import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { CreatingPolicy, DEFAULT_ROOM_CONFIG, ReviewPolicy } from '../../domain/room.constants';
import { DiscussionRoom } from './discussion-room.entity';

/** ERD 1.2 — DiscussionRoomConfig: chính sách tạo nội dung và kiểm duyệt của phòng. */
@Entity('DiscussionRoomConfig')
@Index('IDX_DiscussionRoomConfig_discussion_room_id', ['discussionRoomId'])
export class DiscussionRoomConfig {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_DiscussionRoomConfig' })
  id: string;

  @Column({ name: 'creating_policy', type: 'varchar', length: 160, default: DEFAULT_ROOM_CONFIG.creatingPolicy })
  creatingPolicy: CreatingPolicy;

  @Column({ name: 'review_policy', type: 'varchar', length: 160, default: DEFAULT_ROOM_CONFIG.reviewPolicy })
  reviewPolicy: ReviewPolicy;

  @Column({ name: 'discussion_room_id', type: 'uuid' })
  discussionRoomId: string;

  @ManyToOne(() => DiscussionRoom, (room) => room.configs, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'discussion_room_id', foreignKeyConstraintName: 'FK_DiscussionRoomConfig_discussion_room_id' })
  discussionRoom?: DiscussionRoom;
}
