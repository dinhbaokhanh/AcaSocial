import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { AiJobState } from '../../domain/moderation.constants';
import { ModerationCase } from './moderation-case.entity';

/**
 * ERD 1.15 — AIModerationJob: hàng đợi kiểm duyệt tự động.
 * Giữ đúng ERD: có cả case_id (khóa nghiệp vụ trong bộ ba duy nhất) và moderation_case_id (khóa ngoại);
 * hai cột luôn mang cùng giá trị. Tên cột `attemps` giữ đúng chính tả của ERD.
 * result chỉ lưu kết luận ngắn (hành động AI đề xuất); kết quả đầy đủ nằm ở bảng hạ tầng ai_inference_runs.
 */
@Entity('AIModerationJob')
@Unique('UQ_AIModerationJob_case_id_content_version_policy_version', ['caseId', 'contentVersion', 'policyVersion'])
@Index('IDX_AIModerationJob_state_available_at', ['state', 'availableAt'])
export class AIModerationJob {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_AIModerationJob' })
  id: string;

  @Column({ name: 'case_id', type: 'uuid' })
  caseId: string;

  @Column({ name: 'content_version', type: 'int' })
  contentVersion: number;

  @Column({ name: 'policy_version', type: 'varchar', length: 100 })
  policyVersion: string;

  @Column({ type: 'varchar', length: 300 })
  title: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'varchar', length: 20, default: AiJobState.PENDING })
  state: AiJobState;

  @Column({ name: 'available_at', type: 'timestamptz', default: () => 'now()' })
  availableAt: Date;

  @Column({ name: 'attemps', type: 'int', default: 0 })
  attemps: number;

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
