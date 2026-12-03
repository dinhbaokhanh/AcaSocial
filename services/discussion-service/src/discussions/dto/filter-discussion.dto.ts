import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination/pagination.dto';
import { valuesOf } from '../../domain/enum.util';
import { DiscussionSort, PostStatus } from '../../domain/discussion.constants';
import { LIMITS } from '../../domain/content-limits';

/** GET /discussions?discussionRoomId=…&tagIds=id1,id2&sort=most_votes&page=1 */
export class FilterDiscussionDto extends PaginationQueryDto {
  @IsOptional() @IsUUID('all')
  discussionRoomId?: string;

  @IsOptional() @IsIn(valuesOf(PostStatus))
  status?: PostStatus;

  /** Lọc theo tag (một hoặc nhiều id, phân cách bằng dấu phẩy). */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.split(',').map((s) => s.trim()).filter(Boolean) : value))
  @ArrayMaxSize(LIMITS.TAGS_PER_DISCUSSION.max) @IsUUID('all', { each: true })
  tagIds?: string[];

  @IsOptional() @IsUUID('all')
  authorId?: string;

  @IsOptional() @IsIn(valuesOf(DiscussionSort))
  sort?: DiscussionSort = DiscussionSort.NEWEST;

  @IsOptional() @IsString() @MaxLength(LIMITS.SEARCH_MAX)
  search?: string;
}
