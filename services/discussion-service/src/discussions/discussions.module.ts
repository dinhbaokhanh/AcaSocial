import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Discussion } from './entities/discussion.entity';
import { DiscussionMedia } from './entities/discussion-media.entity';
import { DiscussionRevision } from './entities/discussion-revision.entity';
import { DiscussionsController } from './discussions.controller';
import { DiscussionsService } from './discussions.service';
import { NatsModule } from '../common/nats/nats.module';
import { InternalAttachmentsController } from './internal-attachments.controller';
import { RoomsModule } from '../rooms/rooms.module';

@Module({
  imports: [TypeOrmModule.forFeature([Discussion, DiscussionMedia, DiscussionRevision]), NatsModule, RoomsModule],
  controllers: [DiscussionsController, InternalAttachmentsController],
  providers: [DiscussionsService],
  exports: [DiscussionsService],
})
export class DiscussionsModule {}
