import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/**
 * Lượt "đánh dấu hữu ích" cho một bình luận.
 * Người đánh dấu là tác giả bài viết hoặc một giảng viên. Đây là ý kiến của người đánh dấu,
 * hệ thống không xác nhận nội dung bình luận đúng về mặt học thuật.
 * Mỗi người chỉ có một bản ghi cho mỗi bình luận; gỡ đánh dấu thì ghi revoked_at.
 */
@Entity('comment_helpful_marks')
@Unique(['commentId', 'markerId'])
@Index(['discussionId'])
export class CommentHelpfulMark {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'comment_id', type: 'uuid' }) commentId: string;
  // Lưu kèm bài viết để tính điểm uy tín theo bài mà không phải tra lại bảng comments.
  @Column({ name: 'discussion_id', type: 'uuid' }) discussionId: string;
  @Column({ name: 'marker_id', type: 'uuid' }) markerId: string;
  @Column({ name: 'marker_role', type: 'varchar', length: 20 })
  markerRole: 'author' | 'teacher';
  // Phiên bản bình luận tại thời điểm đánh dấu; bình luận sửa sau đó thì lượt đánh dấu thuộc phiên bản cũ.
  @Column({ name: 'comment_version', type: 'int' }) commentVersion: number;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt: Date | null;
}
