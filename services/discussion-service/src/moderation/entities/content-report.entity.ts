import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { ReportStatus } from '../../domain/moderation.constants';
import { ModerationCase } from './moderation-case.entity';

/** ERD 1.17 — ContentReport: mỗi người chỉ báo cáo một phiên bản của một nội dung một lần. */
@Entity('ContentReport')
@Unique('UQ_ContentReport_entity_id_reporter_id_content_version', ['entityId', 'reporterId', 'contentVersion'])
export class ContentReport {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_ContentReport' })
  id: string;

  @Column({ name: 'entity_id', type: 'uuid' })
  entityId: string;

  @Column({ name: 'reporter_id', type: 'uuid' })
  reporterId: string;

  @Column({ name: 'content_version', type: 'int' })
  contentVersion: number;

  @Column({ type: 'text', default: '' })
  details: string;

  @Column({ type: 'varchar', length: 20, default: ReportStatus.OPEN })
  status: ReportStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'moderation_case_id', type: 'uuid' })
  moderationCaseId: string;

  @ManyToOne(() => ModerationCase, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'moderation_case_id', foreignKeyConstraintName: 'FK_ContentReport_moderation_case_id' })
  moderationCase?: ModerationCase;
}
