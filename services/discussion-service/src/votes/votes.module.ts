import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DiscussionVote } from './entities/discussion-vote.entity';
import { CommentVote } from './entities/comment-vote.entity';
import { VotesController } from './votes.controller';
import { VotesService } from './votes.service';

@Module({
  imports: [TypeOrmModule.forFeature([DiscussionVote, CommentVote])],
  controllers: [VotesController],
  providers: [VotesService],
})
export class VotesModule {}
