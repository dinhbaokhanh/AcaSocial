import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination/pagination.dto';
import { LIMITS } from '../../domain/content-limits';

export class FilterTagDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(LIMITS.SEARCH_MAX)
  search?: string;
}
