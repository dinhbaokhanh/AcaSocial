import { Transform } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsInt, IsString, IsUUID, Length, Min, ValidateIf,
} from 'class-validator';
import { LIMITS } from '../../domain/content-limits';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UpdateDiscussionDto {
  @ValidateIf((_, v) => v !== undefined) @IsInt() @Min(1)
  expectedVersion?: number;

  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString()
  @Length(LIMITS.DISCUSSION_TITLE.min, LIMITS.DISCUSSION_TITLE.max)
  title?: string;

  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString()
  @Length(LIMITS.DISCUSSION_CONTENT.min, LIMITS.DISCUSSION_CONTENT.max)
  content?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsArray() @ArrayMinSize(LIMITS.TAGS_PER_DISCUSSION.min) @ArrayMaxSize(LIMITS.TAGS_PER_DISCUSSION.max)
  @ArrayUnique() @IsUUID('all', { each: true })
  tagIds?: string[];

  @ValidateIf((_, v) => v !== undefined)
  @IsArray() @ArrayMaxSize(LIMITS.MEDIA_PER_DISCUSSION_MAX) @ArrayUnique() @IsUUID('all', { each: true })
  mediaIds?: string[];

  @ValidateIf((_, v) => v !== undefined) @IsBoolean()
  isAnonymous?: boolean;
}
