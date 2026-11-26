import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/** Lịch sử chỉnh sửa bình luận: mỗi phiên bản nội dung là một bản ghi. */
@Entity('comment_revisions')
@Unique(['commentId', 'contentVersion'])
export class CommentRevision {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'comment_id', type: 'uuid' }) commentId: string;
  @Column({ name: 'content_version', type: 'int' }) contentVersion: number;
  @Column({ type: 'text' }) content: string;
  @Column({ name: 'edited_by', type: 'uuid' }) editedBy: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
}
