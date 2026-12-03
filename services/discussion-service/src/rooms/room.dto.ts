import { Transform, Type } from 'class-transformer';
import { IsDate, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { valuesOf } from '../domain/enum.util';
import { CreatingPolicy, ReviewPolicy, RoomStatus, RoomType } from '../domain/room.constants';
import { LIMITS } from '../domain/content-limits';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateRoomDto {
  @Transform(trim) @IsString() @Length(LIMITS.ROOM_NAME.min, LIMITS.ROOM_NAME.max)
  name: string;

  @IsOptional() @IsString() @MaxLength(LIMITS.ROOM_DESCRIPTION_MAX)
  description?: string;

  @IsIn(valuesOf(RoomType))
  roomType: RoomType;

  @ValidateIf((_, value) => value !== undefined && value !== null) @IsUUID()
  parentDiscussionRoomId?: string | null;

  @ValidateIf((_, value) => value !== undefined && value !== null) @IsUUID()
  majorId?: string | null;

  @ValidateIf((_, value) => value !== undefined && value !== null) @IsUUID()
  majorCourseId?: string | null;

  @IsOptional() @IsIn(valuesOf(CreatingPolicy))
  creatingPolicy?: CreatingPolicy;

  @IsOptional() @IsIn(valuesOf(ReviewPolicy))
  reviewPolicy?: ReviewPolicy;

  @IsOptional() @Type(() => Date) @IsDate()
  startAt?: Date;

  @IsOptional() @Type(() => Date) @IsDate()
  endAt?: Date;
}

export class UpdateRoomConfigDto {
  @IsOptional() @IsIn(valuesOf(CreatingPolicy))
  creatingPolicy?: CreatingPolicy;

  @IsOptional() @IsIn(valuesOf(ReviewPolicy))
  reviewPolicy?: ReviewPolicy;
}

export class UpdateRoomStatusDto {
  @Transform(trim) @IsString() @Length(LIMITS.ROOM_STATUS_REASON.min, LIMITS.ROOM_STATUS_REASON.max)
  reason: string;

  @IsIn(valuesOf(RoomStatus))
  status: RoomStatus;
}

export class UpdateRoomDto {
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString()
  @Length(LIMITS.ROOM_NAME.min, LIMITS.ROOM_NAME.max)
  name?: string;

  @ValidateIf((_, v) => v !== undefined) @IsString() @MaxLength(LIMITS.ROOM_DESCRIPTION_MAX)
  description?: string;
}

export class ListRoomsQueryDto {
  @IsOptional() @IsIn(valuesOf(RoomType))
  type?: RoomType;

  @IsOptional() @IsUUID()
  parentDiscussionRoomId?: string;
}
