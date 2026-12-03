import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tag } from './entities/tag.entity';
import { DiscussionTagAssignment } from './entities/discussion-tag-assignment.entity';
import { TagsController } from './tags.controller';
import { TagsService } from './tags.service';

@Module({
  imports: [TypeOrmModule.forFeature([Tag, DiscussionTagAssignment])],
  controllers: [TagsController],
  providers: [TagsService],
})
export class TagsModule {}
