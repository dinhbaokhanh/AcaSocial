import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { Comment } from './comment.entity';

/** ERD 1.10 — CommentRevision: lịch sử phiên bản nội dung bình luận. */
@Entity('CommentRevision')
@Unique('UQ_CommentRevision_comment_id_content_version', ['commentId', 'contentVersion'])
export class CommentRevision {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_CommentRevision' })
  id: string;

  @Column({ name: 'content_version', type: 'int' })
  contentVersion: number;

  @Column({ type: 'text' })
  content: string;

  @Column({ name: 'edited_by', type: 'uuid' })
  editedBy: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'comment_id', type: 'uuid' })
  commentId: string;

  @ManyToOne(() => Comment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'comment_id', foreignKeyConstraintName: 'FK_CommentRevision_comment_id' })
  comment?: Comment;
}
