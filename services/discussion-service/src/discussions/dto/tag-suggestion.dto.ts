import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { LIMITS } from '../../domain/content-limits';

/** POST /discussions/tag-suggestions — nội dung bài đang soạn. */
export class SuggestTagsDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(0, LIMITS.DISCUSSION_TITLE.max)
  title: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, LIMITS.TAG_SUGGESTION_CONTENT_MAX)
  content: string;
}
