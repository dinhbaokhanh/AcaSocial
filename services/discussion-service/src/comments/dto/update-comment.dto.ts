import { Transform } from 'class-transformer';
import { IsString, Length, IsBoolean, ValidateIf } from 'class-validator';
import { LIMITS } from '../../domain/content-limits';
export class UpdateCommentDto {
  @ValidateIf((_, v) => v !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(LIMITS.COMMENT_CONTENT.min, LIMITS.COMMENT_CONTENT.max)
  content?: string;
  @ValidateIf((_, v) => v !== undefined) @IsBoolean() isAnonymous?: boolean;
}
