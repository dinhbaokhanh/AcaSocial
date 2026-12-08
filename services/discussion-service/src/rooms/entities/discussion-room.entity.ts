import {
  Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToOne,
  PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { RoomStatus, RoomType } from '../../domain/room.constants';
import { DiscussionRoomConfig } from './discussion-room-config.entity';
import { RoomAcademicBinding } from './room-academic-binding.entity';

/** ERD 1.1 — DiscussionRoom: phòng thảo luận, phân cấp cha – con. */
@Entity('DiscussionRoom')
export class DiscussionRoom {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_DiscussionRoom' })
  id: string;

  @Column({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'text', default: '' })
  description: string;

  @Column({ name: 'room_type', type: 'varchar', length: 20 })
  roomType: RoomType;

  @Column({ type: 'varchar', length: 20, default: RoomStatus.ACTIVE })
  status: RoomStatus;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy: string;

  @Column({ name: 'updated_by', type: 'uuid' })
  updatedBy: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @Column({ name: 'parent_discussion_room_id', type: 'uuid', nullable: true })
  parentDiscussionRoomId: string | null;

  @ManyToOne(() => DiscussionRoom, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'parent_discussion_room_id',
    foreignKeyConstraintName: 'FK_DiscussionRoom_parent_discussion_room_id',
  })
  parentDiscussionRoom?: DiscussionRoom | null;

  @OneToOne(() => DiscussionRoomConfig, (config) => config.discussionRoom)
  config?: DiscussionRoomConfig | null;

  @OneToOne(() => RoomAcademicBinding, (binding) => binding.discussionRoom)
  academicBinding?: RoomAcademicBinding | null;
}
