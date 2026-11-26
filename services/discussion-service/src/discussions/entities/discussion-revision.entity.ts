import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('discussion_revisions')
@Unique(['discussionId', 'contentVersion'])
export class DiscussionRevision {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'discussion_id', type: 'uuid' }) discussionId: string;
  @Column({ name: 'content_version', type: 'int' }) contentVersion: number;
  @Column({ length: 300 }) title: string;
  @Column({ type: 'text' }) content: string;
  @Column({ name: 'revision_type', type: 'varchar', length: 20, default: 'semantic' })
  revisionType: 'editorial' | 'semantic';
  @Column({ name: 'edited_by', type: 'uuid' }) editedBy: string;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
}
