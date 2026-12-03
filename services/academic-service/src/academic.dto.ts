import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { ACADEMIC_LIMITS as L, CatalogStatus, CourseType } from './domain/academic.constants';
import { valuesOf } from './domain/enum.util';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const code = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class ListDto {
  @Type(() => Number) @IsInt() @Min(1) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}

export class CatalogDto {
  @Transform(code) @IsString() @Length(1, L.CATALOG_CODE_MAX) @Matches(/^[A-Z0-9_-]+$/) code: string;
  @Transform(trim) @IsString() @Length(2, L.CATALOG_NAME_MAX) name: string;
  @IsOptional() @Transform(trim) @IsString() @Length(0, 10000) description?: string;
  @IsOptional() @IsIn(valuesOf(CatalogStatus)) status?: CatalogStatus;
}

export class MajorCourseDto {
  @IsUUID() majorId: string;
  @IsUUID() courseId: string;
  @IsIn(valuesOf(CourseType)) courseType: CourseType;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsInt() @Min(1) @Max(20) recommendedSemester?: number | null;
  @IsOptional() @IsInt() @Min(0) displayOrder?: number;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsInt() @Min(0) @Max(50) credits?: number | null;
}

export class TopicDto {
  @Transform(code) @IsString() @Length(1, L.TOPIC_CODE_MAX) @Matches(/^[A-Z0-9_-]+$/) code: string;
  @Transform(trim) @IsString() @Length(2, L.TOPIC_NAME_MAX) name: string;
  @IsOptional() @Transform(trim) @IsString() @Length(0, 10000) description?: string;
  @ValidateIf((_, value) => value !== undefined && value !== null) @IsUUID() parentTopicId?: string | null;
  @IsOptional() @IsIn(valuesOf(CatalogStatus)) status?: CatalogStatus;
}

export class CourseTopicItemDto {
  @IsUUID() topicId: string;
  @IsOptional() @IsNumber() @Min(0) @Max(1) relevanceWeight?: number;
}

export class SetCourseTopicsDto {
  @IsArray() topics: CourseTopicItemDto[];
}

export class UpdateCatalogDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, L.CATALOG_NAME_MAX) name?: string;
  @IsOptional() @Transform(trim) @IsString() @Length(0, 10000) description?: string;
  @IsOptional() @IsIn(valuesOf(CatalogStatus)) status?: CatalogStatus;
}

export class UpdateTopicDto extends UpdateCatalogDto {
  @ValidateIf((_, value) => value !== undefined && value !== null) @IsUUID()
  parentTopicId?: string | null;
}

export class UpdateCourseDto {
  @IsInt() @Min(1) expectedVersion: number;
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @Length(2, L.CATALOG_NAME_MAX) name?: string;
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @Length(0, 10000) description?: string;
}
