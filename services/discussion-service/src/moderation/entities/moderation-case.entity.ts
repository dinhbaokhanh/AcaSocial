import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { CaseStatus, Severity } from '../../domain/moderation.constants';
import { Discussion } from '../../discussions/entities/discussion.entity';

/**
 * ERD 1.14 — ModerationCase: hồ sơ kiểm duyệt một phiên bản nội dung.
 * entity_id là nội dung cần kiểm duyệt; với bài viết thì entity_id = discussion_id.
 */
@Entity('ModerationCase')
@Index('IDX_ModerationCase_status_created_at', ['status', 'createdAt'])
@Index('IDX_ModerationCase_discussion_id_content_version', ['discussionId', 'contentVersion'])
export class ModerationCase {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_ModerationCase' })
  id: string;

  @Column({ name: 'entity_id', type: 'uuid' })
  entityId: string;

  @Column({ name: 'content_version', type: 'int' })
  contentVersion: number;

  @Column({ type: 'varchar', length: 20, default: CaseStatus.OPEN })
  status: CaseStatus;

  @Column({ type: 'varchar', length: 20, default: Severity.MEDIUM })
  severity: Severity;

  @Column({ name: 'report_count', type: 'int', default: 0 })
  reportCount: number;

  @Column({ name: 'assigned_to', type: 'uuid', nullable: true })
  assignedTo: string | null;

  @Column({ name: 'claimed_at', type: 'timestamptz', nullable: true })
  claimedAt: Date | null;

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @Column({ name: 'discussion_id', type: 'uuid' })
  discussionId: string;

  @ManyToOne(() => Discussion, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'discussion_id', foreignKeyConstraintName: 'FK_ModerationCase_discussion_id' })
  discussion?: Discussion;
}
