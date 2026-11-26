import { Transform, Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  IsInt,
  Min,
  Max,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import { PostingPolicy, RoomType } from './room.entity';

export class CreateRoomDto {
  @IsOptional() @IsEnum(['direct', 'approval']) reviewPolicy?:
    'direct' | 'approval';
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @Length(3, 100)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 200)
  name: string;
  @IsOptional() @IsString() @Length(0, 10000) description?: string;
  @IsEnum(RoomType) roomType: RoomType;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUUID()
  parentRoomId?: string | null;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUUID()
  majorId?: string | null;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUUID()
  majorCourseId?: string | null;
  @IsOptional() @IsEnum(PostingPolicy) postingPolicy?: PostingPolicy;
  @IsOptional() @Type(() => Date) @IsDate() startAt?: Date;
  @IsOptional() @Type(() => Date) @IsDate() endAt?: Date;
}

export class CreateRoomRuleDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Length(2, 40)
  @Matches(/^[A-Z0-9_-]+$/)
  ruleCode: string;
  @IsString() @Length(3, 160) title: string;
  @IsString() @Length(10, 5000) description: string;
  @IsEnum(['low', 'medium', 'high']) severity: 'low' | 'medium' | 'high';
}

export class UpdateRoomPolicyDto {
  @IsOptional() @IsEnum(['direct', 'approval']) reviewPolicy?: 'direct' | 'approval';
  @IsOptional() @IsEnum(PostingPolicy) postingPolicy?: PostingPolicy;
}

export class UpdateRoomStatusDto {
  @IsInt() @Min(1) expectedVersion: number;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Length(3, 1000) reason: string;
  @IsEnum(['active', 'read_only', 'archived']) status:
    'active' | 'read_only' | 'archived';
}

export class UpdateRoomDto {
  @IsInt() @Min(1) expectedVersion: number;
  @ValidateIf((_, v) => v !== undefined) @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @Length(3, 200) name?: string;
  @ValidateIf((_, v) => v !== undefined) @IsString() @Length(0, 10000) description?: string;
}
