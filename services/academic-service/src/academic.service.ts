import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, EntityTarget, In, ObjectLiteral } from 'typeorm';
import {
  CatalogStatus,
  Course,
  CourseTopic,
  Major,
  MajorCourse,
  Topic,
} from './entities';
import {
  UpdateCourseDto,
  CatalogDto,
  CourseTopicItemDto,
  ListDto,
  MajorCourseDto,
  TopicDto,
  UpdateCatalogDto,
  UpdateTopicDto,
} from './academic.dto';
import { CatalogAuditAction, recordCatalogAudit } from './catalog-audits';

@Injectable()
export class AcademicService {
  constructor(private readonly db: DataSource) {}

  private async paged<T extends ObjectLiteral>(entity: EntityTarget<T>, query: ListDto) {
    const [data, totalItems] = await this.db.getRepository(entity).findAndCount({
      order: { createdAt: 'DESC' } as never,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
    return { data, meta: { ...query, totalItems, totalPages: Math.ceil(totalItems / query.limit) } };
  }

  /** Số dòng của `entity` theo từng giá trị `column` trong `ids`. */
  private async countBy<T extends ObjectLiteral>(entity: EntityTarget<T>, column: string, ids: string[]) {
    if (!ids.length) return new Map<string, number>();
    const rows = await this.db.getRepository(entity).createQueryBuilder('x')
      .select(`x.${column}`, 'id')
      .addSelect('COUNT(*)', 'count')
      .where(`x.${column} IN (:...ids)`, { ids })
      .groupBy(`x.${column}`)
      .getRawMany<{ id: string; count: string }>();
    return new Map(rows.map((r) => [r.id, Number(r.count)]));
  }

  async majors(query: ListDto) {
    const page = await this.paged(Major, query);
    const courses = await this.countBy(MajorCourse, 'majorId', page.data.map((m) => m.id));
    return { ...page, data: page.data.map((m) => ({ ...m, courseCount: courses.get(m.id) ?? 0 })) };
  }

  /**
   * Kèm số ngành, số chủ đề và id các liên kết ngành – môn. Phòng môn học gắn với MajorCourse,
   * nên trang quản trị dùng majorCourseIds để đếm phòng của từng môn.
   */
  async courses(query: ListDto) {
    const page = await this.paged(Course, query);
    const ids = page.data.map((c) => c.id);
    const [links, topics] = await Promise.all([
      ids.length
        ? this.db.getRepository(MajorCourse).find({ select: { id: true, courseId: true }, where: { courseId: In(ids) } })
        : [],
      this.countBy(CourseTopic, 'courseId', ids),
    ]);
    return {
      ...page,
      data: page.data.map((c) => {
        const majorCourseIds = links.filter((l) => l.courseId === c.id).map((l) => l.id);
        return { ...c, majorCount: majorCourseIds.length, topicCount: topics.get(c.id) ?? 0, majorCourseIds };
      }),
    };
  }

  async topics(query: ListDto) {
    const page = await this.paged(Topic, query);
    const ids = page.data.map((t) => t.id);
    const courses = await this.countBy(CourseTopic, 'topicId', ids);
    return { ...page, data: page.data.map((t) => ({ ...t, courseCount: courses.get(t.id) ?? 0 })) };
  }

  majorCourses(majorId: string) {
    return this.db.getRepository(MajorCourse).find({
      where: { majorId },
      relations: ['course'],
      order: { displayOrder: 'ASC' },
    });
  }

  courseMajors(courseId: string) {
    return this.db.getRepository(MajorCourse).find({
      where: { courseId },
      relations: ['major'],
    });
  }

  courseTopics(courseId: string) {
    return this.db.getRepository(CourseTopic).find({
      where: { courseId },
      relations: ['topic'],
    });
  }

  async createCatalog(kind: 'major' | 'course', dto: CatalogDto) {
    const entity = kind === 'major' ? Major : Course;
    try {
      return await this.db.getRepository(entity).save(
        this.db.getRepository(entity).create({ ...dto, description: dto.description ?? '' }),
      );
    } catch (error) {
      if ((error as { code?: string }).code === '23505')
        throw new ConflictException(`${kind} code already exists`);
      throw error;
    }
  }

  /** Môn mới luôn ngừng hoạt động; chỉ hoạt động sau khi gắn vào ít nhất một ngành. */
  async createCourse(dto: CatalogDto, actor: string) {
    if (dto.status === CatalogStatus.ACTIVE) throw new BadRequestException('Course becomes active after being linked to a major');
    try {
      return await this.db.transaction(async m => {
        const course = await m.save(Course, m.create(Course, { code: dto.code, name: dto.name, description: dto.description ?? '', status: CatalogStatus.INACTIVE }));
        await recordCatalogAudit(m, { entityId: course.id, actorId: actor, action: CatalogAuditAction.COURSE_CREATED, after: course });
        return course;
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new ConflictException('Course code already exists');
      throw error;
    }
  }

  async updateCourse(id: string, dto: UpdateCourseDto, actor: string) {
    if (dto.name === undefined && dto.description === undefined) throw new BadRequestException('No changes supplied');
    return this.db.transaction(async m => {
      const before = await m.findOne(Course, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!before) throw new NotFoundException('Course not found');
      const changes = { ...(dto.name !== undefined ? { name: dto.name } : {}), ...(dto.description !== undefined ? { description: dto.description } : {}) };
      const result = await m.createQueryBuilder().update(Course).set({ ...changes, metadataVersion: () => 'metadata_version + 1' }).where('id = :id AND metadata_version = :version', { id, version: dto.expectedVersion }).execute();
      if (!result.affected) throw new ConflictException('Content changed; reload before editing');
      const after = await m.findOneByOrFail(Course, { id });
      await recordCatalogAudit(m, { entityId: id, actorId: actor, action: CatalogAuditAction.COURSE_UPDATED, before, after });
      return after;
    });
  }

  async updateCatalog(kind: 'major' | 'course', id: string, dto: UpdateCatalogDto) {
    const entity = kind === 'major' ? Major : Course;
    const item = await this.db.getRepository(entity).findOneBy({ id } as never);
    if (!item) throw new NotFoundException(`${kind} not found`);
    Object.assign(item, dto);
    return this.db.getRepository(entity).save(item);
  }

  async updateTopic(id: string, dto: UpdateTopicDto) {
    const topic = await this.db.getRepository(Topic).findOneBy({ id });
    if (!topic) throw new NotFoundException('Topic not found');
    if (dto.parentTopicId) await this.assertNoCycle(id, dto.parentTopicId);
    Object.assign(topic, dto);
    return this.db.getRepository(Topic).save(topic);
  }

  async addMajorCourse(dto: MajorCourseDto, actor: string) {
    await Promise.all([
      this.exists(Major, dto.majorId, 'Major'),
      this.exists(Course, dto.courseId, 'Course'),
    ]);
    try {
      return await this.db.transaction(async m => {
        const link = await m.save(MajorCourse, m.create(MajorCourse, {
          ...dto,
          recommendedSemester: dto.recommendedSemester ?? null,
          displayOrder: dto.displayOrder ?? 0,
          credits: dto.credits ?? null,
        }));
        await this.syncCourseStatus(m, dto.courseId, actor);
        return link;
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505')
        throw new ConflictException('Course already belongs to this major');
      throw error;
    }
  }

  async removeMajorCourse(id: string, actor: string) {
    await this.db.transaction(async m => {
      const link = await m.findOne(MajorCourse, { where: { id }, select: { id: true, courseId: true } });
      if (!link) throw new NotFoundException('Major course not found');
      await m.delete(MajorCourse, { id });
      await this.syncCourseStatus(m, link.courseId, actor);
    });
  }

  /** Môn hoạt động khi và chỉ khi còn gắn với ít nhất một ngành. */
  private async syncCourseStatus(m: EntityManager, courseId: string, actor: string) {
    const before = await m.findOne(Course, { where: { id: courseId }, lock: { mode: 'pessimistic_write' } });
    if (!before) throw new NotFoundException('Course not found');
    const status = (await m.exists(MajorCourse, { where: { courseId } })) ? CatalogStatus.ACTIVE : CatalogStatus.INACTIVE;
    if (before.status === status) return;
    await m.createQueryBuilder().update(Course).set({ status, metadataVersion: () => 'metadata_version + 1' }).where('id = :id', { id: courseId }).execute();
    const after = await m.findOneByOrFail(Course, { id: courseId });
    await recordCatalogAudit(m, {
      entityId: courseId,
      actorId: actor,
      action: status === CatalogStatus.ACTIVE ? CatalogAuditAction.COURSE_ACTIVATED : CatalogAuditAction.COURSE_DEACTIVATED,
      before,
      after,
    });
  }

  async createTopic(dto: TopicDto) {
    if (dto.parentTopicId) await this.exists(Topic, dto.parentTopicId, 'Parent topic');
    return this.db.getRepository(Topic).save(
      this.db.getRepository(Topic).create({
        ...dto,
        description: dto.description ?? '',
        parentTopicId: dto.parentTopicId ?? null,
      }),
    );
  }

  async setCourseTopics(courseId: string, items: CourseTopicItemDto[]) {
    await this.exists(Course, courseId, 'Course');
    const ids = [...new Set(items.map((item) => item.topicId))];
    if (ids.length !== items.length) throw new BadRequestException('Duplicate topic');
    const topics = ids.length ? await this.db.getRepository(Topic).findBy({ id: In(ids) }) : [];
    if (topics.length !== ids.length || topics.some((topic) => topic.status !== CatalogStatus.ACTIVE))
      throw new BadRequestException('One or more active topics do not exist');
    return this.db.transaction(async (manager) => {
      await manager.delete(CourseTopic, { courseId });
      if (items.length)
        await manager.insert(
          CourseTopic,
          items.map((item) => ({ courseId, topicId: item.topicId, relevanceWeight: item.relevanceWeight ?? 1 })),
        );
      return manager.getRepository(CourseTopic).find({ where: { courseId }, relations: ['topic'] });
    });
  }

  async context(majorCourseId: string) {
    const item = await this.db.getRepository(MajorCourse).findOne({
      where: { id: majorCourseId },
      relations: ['course', 'major'],
    });
    if (!item) throw new NotFoundException('Major course not found');
    if (item.course.status !== CatalogStatus.ACTIVE || item.major.status !== CatalogStatus.ACTIVE)
      throw new NotFoundException('Active academic context not found');
    const topicRows = await this.db.getRepository(CourseTopic).find({
      where: { courseId: item.courseId },
      relations: ['topic'],
    });
    return {
      majorCourseId: item.id,
      majorId: item.majorId,
      courseId: item.courseId,
      major: item.major,
      course: item.course,
      allowedTopics: topicRows.filter((row) => row.topic.status === CatalogStatus.ACTIVE),
    };
  }

  async major(id: string) {
    const major = await this.db.getRepository(Major).findOneBy({ id });
    if (!major || major.status !== CatalogStatus.ACTIVE)
      throw new NotFoundException('Active major not found');
    return major;
  }

  /** Chủ đề cha mới không được là chính nó hoặc một chủ đề con cháu của nó. */
  private async assertNoCycle(id: string, parentId: string) {
    const repo = this.db.getRepository(Topic);
    for (let current: string | null = parentId, depth = 0; current; depth++) {
      if (current === id || depth > 1000) throw new BadRequestException('Topic cannot be its own ancestor');
      const node = await repo.findOne({ where: { id: current }, select: { id: true, parentTopicId: true } });
      if (!node) throw new NotFoundException('Parent topic not found');
      current = node.parentTopicId;
    }
  }

  private async exists<T extends ObjectLiteral>(entity: EntityTarget<T>, id: string, label: string) {
    if (!(await this.db.getRepository(entity).exist({ where: { id } as never })))
      throw new NotFoundException(`${label} not found`);
  }
}
