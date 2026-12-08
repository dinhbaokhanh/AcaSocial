import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { AiJobStatus } from '../../domain/moderation.constants';
import { ModerationCase } from './moderation-case.entity';

/**
 * ERD 1.16 — AIModerationJob: hàng đợi kiểm duyệt tự động.
 * result chỉ lưu kết luận ngắn (hành động AI đề xuất); kết quả đầy đủ nằm ở bảng hạ tầng ai_inference_runs.
 */
@Entity('AIModerationJob')
@Unique('UQ_AIModerationJob_moderation_case_id_content_version', ['moderationCaseId', 'contentVersion'])
@Index('IDX_AIModerationJob_status_available_at', ['status', 'availableAt'])
export class AIModerationJob {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_AIModerationJob' })
  id: string;

  @Column({ name: 'content_version', type: 'int' })
  contentVersion: number;

  @Column({ type: 'varchar', length: 300 })
  title: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'varchar', length: 20, default: AiJobStatus.PENDING })
  status: AiJobStatus;

  @Column({ name: 'available_at', type: 'timestamptz', default: () => 'now()' })
  availableAt: Date;

  @Column({ type: 'int', default: 0 })
  attempt: number;

  @Column({ name: 'lease_until', type: 'timestamptz', nullable: true })
  leaseUntil: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  result: string | null;

  @Column({ name: 'error_code', type: 'varchar', length: 100, nullable: true })
  errorCode: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'moderation_case_id', type: 'uuid' })
  moderationCaseId: string;

  @ManyToOne(() => ModerationCase, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'moderation_case_id', foreignKeyConstraintName: 'FK_AIModerationJob_moderation_case_id' })
  moderationCase?: ModerationCase;
}
