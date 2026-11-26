import { Transform } from 'class-transformer';
import {
  IsArray,
  ArrayMaxSize,
  ArrayUnique,
  IsString,
  Length,
  IsUUID,
  IsBoolean,
  ValidateIf,
} from 'class-validator';
export class CreateDiscussionDto {
  @IsUUID('all')
  roomId: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID('all')
  majorCourseId?: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(10, 300)
  title: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(20, 100000)
  content: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  tagIds?: string[];
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  mediaIds?: string[];
  @ValidateIf((_, v) => v !== undefined) @IsBoolean() isAnonymous?: boolean;
}
