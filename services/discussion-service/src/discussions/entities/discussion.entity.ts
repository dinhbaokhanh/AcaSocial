import {
  Column, CreateDateColumn, DeleteDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany,
  PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { ModerationStatus, PostStatus } from '../../domain/discussion.constants';
import { DiscussionRoom } from '../../rooms/entities/discussion-room.entity';
import { DiscussionMedia } from './discussion-media.entity';
import { DiscussionTagAssignment } from '../../tags/entities/discussion-tag-assignment.entity';
import { Comment } from '../../comments/entities/comment.entity';

/**
 * ERD 1.4 — Discussion: bài viết trong phòng thảo luận.
 * author_id, major_id, major_course_id là tham chiếu logic sang Identity/Academic Service.
 * Nội dung bản sửa chờ duyệt nằm trong DiscussionRevision (revision_type = pending);
 * cột pending_revision chỉ báo có bản sửa đang chờ hay không.
 */
@Entity('Discussion')
@Index('IDX_Discussion_discussion_room_id', ['discussionRoomId'])
export class Discussion {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_Discussion' })
  id: string;

  @Column({ name: 'major_id', type: 'uuid', nullable: true })
  majorId: string | null;

  @Column({ name: 'author_id', type: 'uuid', nullable: true })
  authorId: string | null;

  @Column({ name: 'major_course_id', type: 'uuid', nullable: true })
  majorCourseId: string | null;

  @Column({ type: 'varchar', length: 300 })
  title: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'varchar', length: 20, default: PostStatus.OPEN })
  status: PostStatus;

  @Column({ name: 'pending_revision', type: 'boolean', default: false })
  pendingRevision: boolean;

  @Column({ name: 'is_anonymous', type: 'boolean', default: false })
  isAnonymous: boolean;

  @Column({ name: 'upvote_count', type: 'int', default: 0 })
  upvoteCount: number;

  @Column({ name: 'downvote_count', type: 'int', default: 0 })
  downvoteCount: number;

  @Column({ name: 'moderation_status', type: 'varchar', length: 20, default: ModerationStatus.PENDING })
  moderationStatus: ModerationStatus;

  @Column({ name: 'moderation_note', type: 'text', nullable: true })
  moderationNote: string | null;

  /** Luôn bằng visibilityOf(moderation_status); xem domain/discussion.constants. */
  @Column({ type: 'boolean', default: true })
  visibility: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;

  @Column({ name: 'comment_count', type: 'int', default: 0 })
  commentCount: number;

  @Column({ name: 'view_count', type: 'int', default: 0 })
  viewCount: number;

  @Column({ name: 'content_version', type: 'int', default: 1 })
  contentVersion: number;

  @Column({ name: 'comments_locked', type: 'boolean', default: false })
  commentsLocked: boolean;

  @Column({ name: 'comments_locked_at', type: 'timestamptz', nullable: true })
  commentsLockedAt: Date | null;

  // Tên cột giữ đúng ERD.
  @Column({ name: 'comment_lock_by', type: 'uuid', nullable: true })
  commentLockBy: string | null;

  @Column({ name: 'comments_lock_reason', type: 'text', nullable: true })
  commentsLockReason: string | null;

  @Column({ name: 'discussion_room_id', type: 'uuid' })
  discussionRoomId: string;

  @ManyToOne(() => DiscussionRoom, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'discussion_room_id', foreignKeyConstraintName: 'FK_Discussion_discussion_room_id' })
  discussionRoom?: DiscussionRoom;

  @OneToMany(() => DiscussionMedia, (media) => media.discussion)
  media?: DiscussionMedia[];

  @OneToMany(() => DiscussionTagAssignment, (assignment) => assignment.discussion)
  tagAssignments?: DiscussionTagAssignment[];

  @OneToMany(() => Comment, (comment) => comment.discussion)
  comments?: Comment[];
}
