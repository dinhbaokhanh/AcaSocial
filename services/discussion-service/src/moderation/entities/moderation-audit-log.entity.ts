import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { AuditAction } from '../../domain/moderation.constants';
import { ModerationCase } from './moderation-case.entity';

/** ERD 1.18 — ModerationAuditLog: nhật ký thao tác kiểm duyệt. */
@Entity('ModerationAuditLog')
@Index('IDX_ModerationAuditLog_moderation_case_id_created_at', ['moderationCaseId', 'createdAt'])
export class ModerationAuditLog {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_ModerationAuditLog' })
  id: string;

  @Column({ name: 'entity_id', type: 'uuid' })
  entityId: string;

  @Column({ type: 'varchar', length: 40 })
  action: AuditAction;

  @Column({ name: 'actor_id', type: 'uuid' })
  actorId: string;

  @Column({ type: 'text', default: '' })
  note: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'moderation_case_id', type: 'uuid' })
  moderationCaseId: string;

  @ManyToOne(() => ModerationCase, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'moderation_case_id', foreignKeyConstraintName: 'FK_ModerationAuditLog_moderation_case_id' })
  moderationCase?: ModerationCase;
}
