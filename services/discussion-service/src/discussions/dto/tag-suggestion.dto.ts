import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

/** POST /discussions/tag-suggestions — nội dung bài đang soạn. */
export class SuggestTagsDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(0, 300)
  title: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 20000)
  content: string;
}
