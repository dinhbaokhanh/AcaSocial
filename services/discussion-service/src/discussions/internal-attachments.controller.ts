import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DiscussionMedia } from './entities/discussion-media.entity';

/** API nội bộ cho Media Service: tệp còn được bài viết chưa xóa sử dụng hay không. */
@Controller('internal/attachments')
export class InternalAttachmentsController {
  constructor(private readonly db: DataSource) {}

  @Get(':id/usage')
  async usage(@Param('id', ParseUUIDPipe) id: string) {
    const count = await this.db.getRepository(DiscussionMedia).createQueryBuilder('dm')
      .innerJoin('dm.discussion', 'd')
      .where('dm.mediaId = :id', { id })
      .getCount();
    return { count };
  }
}
