import { Column, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { DiscussionRoom } from './discussion-room.entity';

/**
 * ERD 1.4 — RoomAcademicBinding: liên kết phòng với ngành/môn của Academic Service.
 * major_id, major_course_id là tham chiếu logic (khác database, không có khóa ngoại).
 * Quan hệ 1–1 với phòng nên discussion_room_id là duy nhất.
 */
@Entity('RoomAcademicBinding')
@Unique('UQ_RoomAcademicBinding_discussion_room_id', ['discussionRoomId'])
export class RoomAcademicBinding {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_RoomAcademicBinding' })
  id: string;

  @Column({ name: 'major_id', type: 'uuid' })
  majorId: string;

  @Column({ name: 'major_course_id', type: 'uuid', nullable: true })
  majorCourseId: string | null;

  @Column({ name: 'discussion_room_id', type: 'uuid' })
  discussionRoomId: string;

  @OneToOne(() => DiscussionRoom, (room) => room.academicBinding, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'discussion_room_id', foreignKeyConstraintName: 'FK_RoomAcademicBinding_discussion_room_id' })
  discussionRoom?: DiscussionRoom;
}
