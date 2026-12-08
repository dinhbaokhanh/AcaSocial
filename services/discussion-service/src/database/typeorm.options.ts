import { DiscussionOnly1792200000000 } from '../events/discussion-only.migration';
import { RoomLifecycle1791700000000 } from '../room-lifecycle.migration';
import { AiCases1791800000000 } from '../moderation/ai-cases.migration';
import { RoomAdministration1791600000000 } from '../room-administration.migration';
import { RoomPostPolicy1791200000000 } from '../events/room-post-policy.migration';
import { MajorCourseContext1791300000000 } from '../events/major-course-context.migration';
import { TagCourse1791400000000 } from '../events/tag-course.migration';
import { AnonymousAlias1791500000000 } from '../events/anonymous-alias.migration';
import { DiscussionOutbox1789090000000 } from '../events/outbox.migration';
import { DiscussionBaseline1790200000000 } from '../events/discussion-baseline.migration';
import { CommunityFoundation1790201000000 } from '../events/community-foundation.migration';
import { TrustGovernance1790300000000 } from '../events/trust-governance.migration';
import { RemoveAcademicVerification1790800000000 } from '../events/remove-academic-verification.migration';
import { SeedProvenance1790910000000 } from '../events/seed-provenance.migration';
import { PostPublication1791000000000 } from '../events/post-publication.migration';
import { AnonymousAlias } from '../common/anonymous-alias.entity';
import { DiscussionRoom } from '../rooms/entities/discussion-room.entity';
import { DiscussionRoomConfig } from '../rooms/entities/discussion-room-config.entity';
import { DiscussionRoomConfigAudit } from '../rooms/entities/discussion-room-config-audit.entity';
import { RoomAcademicBinding } from '../rooms/entities/room-academic-binding.entity';
import { Discussion } from '../discussions/entities/discussion.entity';
import { DiscussionRevision } from '../discussions/entities/discussion-revision.entity';
import { DiscussionMedia } from '../discussions/entities/discussion-media.entity';
import { Comment } from '../comments/entities/comment.entity';
import { CommentRevision } from '../comments/entities/comment-revision.entity';
import { CommentHelpfulMark } from '../comments/entities/comment-helpful-mark.entity';
import { Tag } from '../tags/entities/tag.entity';
import { DiscussionTagAssignment } from '../tags/entities/discussion-tag-assignment.entity';
import { DiscussionVote } from '../votes/entities/discussion-vote.entity';
import { CommentVote } from '../votes/entities/comment-vote.entity';
import { ModerationCase } from '../moderation/entities/moderation-case.entity';
import { AIModerationJob } from '../moderation/entities/ai-moderation-job.entity';
import { ContentReport } from '../moderation/entities/content-report.entity';
import { ModerationReview } from '../moderation/entities/moderation-review.entity';
import { ModerationAudit } from '../moderation/entities/moderation-audit.entity';
import { AlignErd1792400000000 } from './migrations/1792400000000-align-erd.migration';
import { AiJobDropPolicyVersion1792500000000 } from './migrations/1792500000000-ai-job-drop-policy-version.migration';
import { ErdFinal1792600000000 } from './migrations/1792600000000-erd-final.migration';

/** 19 bảng của Discussion Service theo ERD, cộng bảng hạ tầng anonymous_aliases. */
export const ENTITIES = [
  DiscussionRoom, DiscussionRoomConfig, DiscussionRoomConfigAudit, RoomAcademicBinding,
  Discussion, DiscussionRevision, DiscussionMedia,
  Comment, CommentRevision, CommentHelpfulMark,
  Tag, DiscussionTagAssignment,
  DiscussionVote, CommentVote,
  ModerationCase, AIModerationJob, ContentReport, ModerationReview, ModerationAudit,
  AnonymousAlias,
];

export const MIGRATIONS = [
  DiscussionOutbox1789090000000,
  DiscussionBaseline1790200000000,
  CommunityFoundation1790201000000,
  TrustGovernance1790300000000,
  RemoveAcademicVerification1790800000000,
  SeedProvenance1790910000000,
  PostPublication1791000000000,
  RoomPostPolicy1791200000000,
  MajorCourseContext1791300000000,
  TagCourse1791400000000,
  AnonymousAlias1791500000000,
  RoomAdministration1791600000000,
  RoomLifecycle1791700000000,
  AiCases1791800000000,
  DiscussionOnly1792200000000,
  AlignErd1792400000000,
  AiJobDropPolicyVersion1792500000000,
  ErdFinal1792600000000,
];
