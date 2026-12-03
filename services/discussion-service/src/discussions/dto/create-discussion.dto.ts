import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsString, IsUUID, Length, ValidateIf, ValidateNested,
} from 'class-validator';
import { LIMITS } from '../../domain/content-limits';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Tag người dùng chọn từ gợi ý của AI: lưu với source = ai và topic_id do AI trả về. */
export class AiTagChoiceDto {
  @IsUUID('all') tagId: string;
  @ValidateIf((_, v) => v !== undefined && v !== null) @IsUUID('all') topicId?: string | null;
}

export class CreateDiscussionDto {
  @IsUUID('all')
  discussionRoomId: string;

  @ValidateIf((_, v) => v !== undefined) @IsUUID('all')
  majorCourseId?: string;

  @Transform(trim) @IsString() @Length(LIMITS.DISCUSSION_TITLE.min, LIMITS.DISCUSSION_TITLE.max)
  title: string;

  @Transform(trim) @IsString() @Length(LIMITS.DISCUSSION_CONTENT.min, LIMITS.DISCUSSION_CONTENT.max)
  content: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsArray() @ArrayMaxSize(LIMITS.TAGS_PER_DISCUSSION.max) @ArrayUnique() @IsUUID('all', { each: true })
  tagIds?: string[];

  @ValidateIf((_, v) => v !== undefined)
  @IsArray() @ArrayMaxSize(LIMITS.TAGS_PER_DISCUSSION.max) @ValidateNested({ each: true }) @Type(() => AiTagChoiceDto)
  aiTags?: AiTagChoiceDto[];

  @ValidateIf((_, v) => v !== undefined)
  @IsArray() @ArrayMaxSize(LIMITS.MEDIA_PER_DISCUSSION_MAX) @ArrayUnique() @IsUUID('all', { each: true })
  mediaIds?: string[];

  @ValidateIf((_, v) => v !== undefined) @IsBoolean()
  isAnonymous?: boolean;
}
