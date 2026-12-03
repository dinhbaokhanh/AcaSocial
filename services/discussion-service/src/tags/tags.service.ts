import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tag } from './entities/tag.entity';
import { DiscussionTagAssignment } from './entities/discussion-tag-assignment.entity';
import { CreateTagDto } from './dto/create-tag.dto';
import { UpdateTagDto } from './dto/update-tag.dto';
import { FilterTagDto } from './dto/filter-tag.dto';
import { PaginatedResult } from '../common/pagination/paginated-result.interface';
import { ACTIVE_TAG_ASSIGNMENT_STATUSES } from '../domain/tag.constants';

const UNIQUE_VIOLATION = '23505';

@Injectable()
export class TagsService {
  constructor(@InjectRepository(Tag) private readonly tagRepo: Repository<Tag>) {}

  async create(dto: CreateTagDto): Promise<Tag> {
    try {
      return await this.tagRepo.save(this.tagRepo.create({ name: dto.name, description: dto.description ?? null }));
    } catch (error) {
      this.handleDuplicateError(error);
      throw error;
    }
  }

  /** Danh sách tag, mặc định sắp xếp theo số lượt sử dụng giảm dần. */
  async findAll(filter: FilterTagDto): Promise<PaginatedResult<Tag>> {
    const { page = 1, limit = 20, search } = filter;
    const qb = this.tagRepo.createQueryBuilder('t');
    if (search) qb.andWhere('t.name ILIKE :search', { search: `%${search}%` });
    qb.orderBy('t.usageCount', 'DESC').addOrderBy('t.createdAt', 'DESC');
    const [data, totalItems] = await qb.skip((page - 1) * limit).take(limit).getManyAndCount();
    return { data, meta: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) } };
  }

  async findOne(id: string): Promise<Tag> {
    const tag = await this.tagRepo.findOneBy({ id });
    if (!tag) throw new NotFoundException('Tag not found');
    return tag;
  }

  async update(id: string, dto: UpdateTagDto): Promise<Tag> {
    try {
      return await this.tagRepo.manager.transaction(async (m) => {
        const tag = await m.findOne(Tag, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!tag) throw new NotFoundException('Tag not found');
        if (dto.name !== undefined) tag.name = dto.name;
        if (dto.description !== undefined) tag.description = dto.description;
        return m.save(tag);
      });
    } catch (error) {
      this.handleDuplicateError(error);
      throw error;
    }
  }

  /** Không xóa tag còn được bài viết chưa xóa sử dụng; kiểm tra liên kết thật thay vì tin bộ đếm. */
  async remove(id: string): Promise<{ message: string }> {
    await this.tagRepo.manager.transaction(async (m) => {
      const tag = await m.findOne(Tag, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!tag) throw new NotFoundException('Tag not found');
      const used = await m.createQueryBuilder(DiscussionTagAssignment, 'a')
        .innerJoin('a.discussion', 'd')
        .where('a.tagId = :id', { id })
        .andWhere('a.status IN (:...statuses)', { statuses: ACTIVE_TAG_ASSIGNMENT_STATUSES })
        .getExists();
      if (used) throw new BadRequestException('Cannot delete tag that is currently in use');
      // Lịch sử gắn tag của bài đã xóa hoặc bản đề xuất cũ không giữ tag lại.
      await m.delete(DiscussionTagAssignment, { tagId: id });
      await m.remove(tag);
    });
    return { message: 'Tag deleted successfully' };
  }

  private handleDuplicateError(error: unknown) {
    if ((error as { code?: string }).code === UNIQUE_VIOLATION) throw new ConflictException('Tag name already exists');
  }
}
