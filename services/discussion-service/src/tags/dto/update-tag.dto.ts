import { Transform } from 'class-transformer';
import { IsString, Length, MaxLength, ValidateIf } from 'class-validator';
import { LIMITS } from '../../domain/content-limits';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UpdateTagDto {
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @Length(LIMITS.TAG_NAME.min, LIMITS.TAG_NAME.max)
  name?: string;

  @ValidateIf((_, v) => v !== undefined) @IsString() @MaxLength(LIMITS.TAG_DESCRIPTION_MAX)
  description?: string;
}
