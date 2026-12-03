import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination/pagination.dto';
import { valuesOf } from '../../domain/enum.util';
import { CommentSort } from '../../domain/discussion.constants';

export class FilterCommentDto extends PaginationQueryDto {
  @IsOptional() @IsUUID('all')
  parentCommentId?: string;

  @IsOptional() @IsIn(valuesOf(CommentSort))
  sort?: CommentSort = CommentSort.NEWEST;
}
