import {
  Column, CreateDateColumn, DeleteDateColumn, Entity, JoinColumn, ManyToOne, OneToMany,
  PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { Discussion } from '../../discussions/entities/discussion.entity';

/**
 * ERD 1.6 — Comment: bình luận phân cấp cha – con.
 * Bình luận không qua kiểm duyệt; vi phạm thì bị xóa tay (xóa mềm qua deleted_at).
 */
@Entity('Comment')
export class Comment {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_Comment' })
  id: string;

  @Column({ name: 'author_id', type: 'uuid' })
  authorId: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ name: 'content_version', type: 'int', default: 1 })
  contentVersion: number;

  @Column({ name: 'is_anonymous', type: 'boolean', default: false })
  isAnonymous: boolean;

  @Column({ name: 'upvote_count', type: 'int', default: 0 })
  upvoteCount: number;

  @Column({ name: 'downvote_count', type: 'int', default: 0 })
  downvoteCount: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;

  @Column({ name: 'parent_comment_id', type: 'uuid', nullable: true })
  parentCommentId: string | null;

  @ManyToOne(() => Comment, (comment) => comment.replies, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'parent_comment_id', foreignKeyConstraintName: 'FK_Comment_parent_comment_id' })
  parentComment?: Comment | null;

  @OneToMany(() => Comment, (comment) => comment.parentComment)
  replies?: Comment[];

  @Column({ name: 'discussion_id', type: 'uuid' })
  discussionId: string;

  @ManyToOne(() => Discussion, (discussion) => discussion.comments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'discussion_id', foreignKeyConstraintName: 'FK_Comment_discussion_id' })
  discussion?: Discussion;
}
