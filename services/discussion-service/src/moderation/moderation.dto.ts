import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { valuesOf } from '../domain/enum.util';
import { ModerationStatus } from '../domain/discussion.constants';
import { CaseStatus, REVIEW_DECISIONS, ReportReason, ReviewQueueFilter } from '../domain/moderation.constants';
import type { ReviewDecision } from '../domain/moderation.constants';
import { LIMITS } from '../domain/content-limits';

const MAX_PAGE = 100_000;

export class ReviewContentDto {
  @IsOptional() @IsIn(valuesOf(ModerationStatus))
  expectedModerationStatus?: ModerationStatus;

  @IsIn([...REVIEW_DECISIONS])
  decision: ReviewDecision;

  @IsInt() @Min(1)
  expectedVersion: number;

  @IsString()
  expectedContent: string;

  @IsOptional() @IsString() @MaxLength(LIMITS.MODERATION_NOTE_MAX)
  note?: string;
}

export class ReviewQueueQueryDto {
  @IsOptional() @IsIn(valuesOf(ReviewQueueFilter))
  status: ReviewQueueFilter = ReviewQueueFilter.PENDING;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_PAGE)
  page = 1;

  @IsOptional() @IsUUID('all')
  discussionRoomId?: string;

  @IsOptional() @IsString() @MaxLength(LIMITS.SEARCH_MAX)
  search?: string;
}

export class ReportDto {
  @IsUUID('all')
  entityId: string;

  @IsInt() @Min(1)
  contentVersion: number;

  @IsIn(valuesOf(ReportReason))
  reasonCode: ReportReason;

  @IsOptional() @IsString() @MaxLength(LIMITS.REPORT_DETAILS_MAX)
  details?: string;
}

export class CaseListQueryDto {
  @IsOptional() @IsIn(valuesOf(CaseStatus))
  status: CaseStatus = CaseStatus.OPEN;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_PAGE)
  page = 1;

  @IsOptional() @IsUUID('all')
  discussionRoomId?: string;

  @IsOptional() @IsIn(valuesOf(ReportReason))
  reason?: ReportReason;

  @IsOptional() @IsUUID('all')
  caseId?: string;
}
