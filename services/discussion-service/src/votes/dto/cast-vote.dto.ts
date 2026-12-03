import { IsIn } from 'class-validator';
import { valuesOf } from '../../domain/enum.util';
import { VoteType } from '../../domain/discussion.constants';

/** POST /discussions/:id/vote hoặc /comments/:id/vote — { "voteType": "upvote" } */
export class CastVoteDto {
  @IsIn(valuesOf(VoteType), { message: 'voteType phải là upvote hoặc downvote' })
  voteType: VoteType;
}
