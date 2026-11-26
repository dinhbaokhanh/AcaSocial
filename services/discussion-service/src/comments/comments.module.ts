import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Comment } from './entities/comment.entity';
import { CommentHelpfulMark } from './entities/comment-helpful-mark.entity';
import { CommentRevision } from './entities/comment-revision.entity';
import { Discussion } from '../discussions/entities/discussion.entity';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { NatsModule } from '../common/nats/nats.module';
import { RoomsModule } from '../rooms/rooms.module';

@Module({
  imports: [TypeOrmModule.forFeature([Comment, Discussion, CommentHelpfulMark, CommentRevision]), NatsModule, RoomsModule],
  controllers: [CommentsController],
  providers: [CommentsService],
})
export class CommentsModule {}
