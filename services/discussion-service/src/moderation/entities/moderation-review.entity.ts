import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ModerationDecision } from '../../domain/moderation.constants';
import { ModerationCase } from './moderation-case.entity';

/** ERD 1.17 — ModerationReview: quyết định của kiểm duyệt viên trong một hồ sơ. */
@Entity('ModerationReview')
@Index('IDX_ModerationReview_moderation_case_id', ['moderationCaseId'])
export class ModerationReview {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_ModerationReview' })
  id: string;

  @Column({ name: 'entity_id', type: 'uuid' })
  entityId: string;

  @Column({ name: 'content_version', type: 'int' })
  contentVersion: number;

  @Column({ type: 'varchar', length: 20 })
  decision: ModerationDecision;

  @Column({ type: 'text', default: '' })
  note: string;

  @Column({ name: 'reviewer_id', type: 'uuid' })
  reviewerId: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'moderation_case_id', type: 'uuid' })
  moderationCaseId: string;

  @ManyToOne(() => ModerationCase, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'moderation_case_id', foreignKeyConstraintName: 'FK_ModerationReview_moderation_case_id' })
  moderationCase?: ModerationCase;
}
