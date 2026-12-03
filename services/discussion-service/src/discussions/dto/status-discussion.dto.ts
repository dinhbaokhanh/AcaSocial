import { IsIn } from 'class-validator';
import { valuesOf } from '../../domain/enum.util';
import { PostStatus } from '../../domain/discussion.constants';

export class StatusDiscussionDto {
  @IsIn(valuesOf(PostStatus))
  status: PostStatus;
}
