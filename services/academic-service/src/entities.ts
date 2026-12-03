import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique, UpdateDateColumn,
} from 'typeorm';
import { ACADEMIC_LIMITS as L, CatalogStatus, CourseType } from './domain/academic.constants';

// Giữ đường import cũ cho các module đang dùng.
export { CatalogStatus, CourseType } from './domain/academic.constants';

/** ERD Academic 1 — Major: ngành học của trường. */
@Entity('Major')
@Unique('UQ_Major_code', ['code'])
export class Major {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_Major' }) id: string;
  @Column({ type: 'varchar', length: L.CATALOG_CODE_MAX }) code: string;
  @Column({ type: 'varchar', length: L.CATALOG_NAME_MAX }) name: string;
  @Column({ type: 'text', default: '' }) description: string;
  @Column({ type: 'varchar', length: L.STATUS_MAX, default: CatalogStatus.ACTIVE }) status: CatalogStatus;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}

/** ERD Academic 2 — Course: danh mục môn học dùng chung, một môn có thể thuộc nhiều ngành. */
@Entity('Course')
@Unique('UQ_Course_code', ['code'])
export class Course {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_Course' }) id: string;
  @Column({ type: 'varchar', length: L.CATALOG_CODE_MAX, nullable: true }) code: string | null;
  @Column({ type: 'varchar', length: L.CATALOG_NAME_MAX }) name: string;
  @Column({ type: 'text', default: '' }) description: string;
  @Column({ type: 'varchar', length: L.STATUS_MAX, default: CatalogStatus.ACTIVE }) status: CatalogStatus;
  /** Tăng 1 sau mỗi lần sửa; phát hiện xung đột khi hai người cùng sửa. */
  @Column({ name: 'metadata_version', type: 'int', default: 1 }) metadataVersion: number;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}

/**
 * ERD Academic 3 — MajorCourse: môn học thuộc ngành và cách bố trí trong ngành.
 * Xóa ngành thì xóa liên kết (CASCADE); không xóa được môn còn thuộc ngành (RESTRICT).
 */
@Entity('MajorCourse')
@Unique('UQ_MajorCourse_major_id_course_id', ['majorId', 'courseId'])
@Index('IDX_MajorCourse_course_id', ['courseId'])
export class MajorCourse {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_MajorCourse' }) id: string;
  @Column({ name: 'major_id', type: 'uuid' }) majorId: string;
  @ManyToOne(() => Major, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'major_id', foreignKeyConstraintName: 'FK_MajorCourse_major_id' }) major: Major;
  @Column({ name: 'course_id', type: 'uuid' }) courseId: string;
  @ManyToOne(() => Course, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'course_id', foreignKeyConstraintName: 'FK_MajorCourse_course_id' }) course: Course;
  @Column({ name: 'course_type', type: 'varchar', length: L.STATUS_MAX }) courseType: CourseType;
  @Column({ name: 'recommended_semester', type: 'int', nullable: true }) recommendedSemester: number | null;
  @Column({ name: 'display_order', type: 'int', default: 0 }) displayOrder: number;
  @Column({ type: 'int', nullable: true }) credits: number | null;
}

/**
 * ERD Academic 4 — Topic: chủ đề kiến thức theo cấu trúc cha – con.
 * Không xóa được chủ đề còn chủ đề con (RESTRICT).
 */
@Entity('Topic')
@Unique('UQ_Topic_code', ['code'])
@Index('IDX_Topic_parent_topic_id', ['parentTopicId'])
@Check('CHK_Topic_parent_not_self', 'parent_topic_id IS NULL OR parent_topic_id <> id')
export class Topic {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_Topic' }) id: string;
  @Column({ type: 'varchar', length: L.TOPIC_CODE_MAX }) code: string;
  @Column({ type: 'varchar', length: L.TOPIC_NAME_MAX }) name: string;
  @Column({ type: 'text', default: '' }) description: string;
  /** Từ khóa để AI Service gợi ý chủ đề cho bài đăng. */
  @Column({ type: 'jsonb', default: () => "'[]'" }) keywords: string[];
  @Column({ name: 'parent_topic_id', type: 'uuid', nullable: true }) parentTopicId: string | null;
  @ManyToOne(() => Topic, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'parent_topic_id', foreignKeyConstraintName: 'FK_Topic_parent_topic_id' })
  parentTopic?: Topic | null;
  @Column({ type: 'varchar', length: L.STATUS_MAX, default: CatalogStatus.ACTIVE }) status: CatalogStatus;
  @Column({ name: 'taxonomy_version', type: 'int', default: 1 }) taxonomyVersion: number;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}

/** ERD Academic 5 — CourseTopic: chủ đề liên quan đến môn học; xóa môn hoặc chủ đề thì xóa liên kết. */
@Entity('CourseTopic')
@Unique('UQ_CourseTopic_course_id_topic_id', ['courseId', 'topicId'])
@Index('IDX_CourseTopic_topic_id', ['topicId'])
export class CourseTopic {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_CourseTopic' }) id: string;
  @Column({ name: 'course_id', type: 'uuid' }) courseId: string;
  @ManyToOne(() => Course, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'course_id', foreignKeyConstraintName: 'FK_CourseTopic_course_id' }) course: Course;
  @Column({ name: 'topic_id', type: 'uuid' }) topicId: string;
  @ManyToOne(() => Topic, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'topic_id', foreignKeyConstraintName: 'FK_CourseTopic_topic_id' }) topic: Topic;
  @Column({ name: 'relevance_weight', type: 'real', default: 1 }) relevanceWeight: number;
}
