import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

/** ERD 1.13 — Tag: danh mục tag dùng để phân loại bài viết. */
@Entity('Tag')
@Unique('UQ_Tag_name', ['name'])
export class Tag {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_Tag' })
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'usage_count', type: 'int', default: 0 })
  usageCount: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
