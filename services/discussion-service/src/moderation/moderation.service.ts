import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { Brackets, DataSource, EntityManager, In, ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { lockPost, requireStaff } from '../common/content-policy';
import { GatewayUser } from '../common/decorators/current-user.decorator';
import { Discussion } from '../discussions/entities/discussion.entity';
import { DiscussionRevision } from '../discussions/entities/discussion-revision.entity';
import { DiscussionMedia } from '../discussions/entities/discussion-media.entity';
import { DiscussionsService } from '../discussions/discussions.service';
import { DiscussionRoom } from '../rooms/entities/discussion-room.entity';
import { closePendingRevisions, latestPendingRevision } from '../discussions/revisions';
import { acceptProposedTags, rejectProposedTags } from '../tags/tag-assignments';
import { MediaReferenceService } from '../common/media-reference.service';
import { ContentPresenter } from '../common/content-presenter';
import { OutboxService } from '../events/outbox.service';
import { ReviewContentDto, ReviewQueueQueryDto } from './moderation.dto';
import { ModerationReview } from './entities/moderation-review.entity';
import { AIModerationJob } from './entities/ai-moderation-job.entity';
import { inferenceResults } from './ai-inference-runs';
import { audit, openCaseFor, resolveCases } from './moderation-cases';
import { moderationConfig, type ModerationConfig } from '../config/moderation.config';
import {
  AWAITING_REVIEW_STATUSES, ContentKind, ModerationStatus, RevisionType, visibilityOf,
} from '../domain/discussion.constants';
import { AuditAction, ModerationDecision, ReviewQueueFilter } from '../domain/moderation.constants';
import { valuesOf } from '../domain/enum.util';
import { LIMITS } from '../domain/content-limits';

/** Bộ lọc hàng đợi → các trạng thái kiểm duyệt của bài viết. */
const QUEUE_STATUSES: Record<ReviewQueueFilter, readonly ModerationStatus[]> = {
  [ReviewQueueFilter.PENDING]: AWAITING_REVIEW_STATUSES,
  [ReviewQueueFilter.APPROVED]: [ModerationStatus.APPROVED],
  [ReviewQueueFilter.HIDDEN]: [ModerationStatus.HIDDEN],
};

/** Trạng thái bài viết sau quyết định của kiểm duyệt viên (khi không có bản sửa chờ duyệt). */
const STATUS_AFTER_DECISION: Record<Exclude<ModerationDecision, typeof ModerationDecision.DELETE>, ModerationStatus> = {
  [ModerationDecision.ALLOW]: ModerationStatus.APPROVED,
  [ModerationDecision.HOLD]: ModerationStatus.HELD,
  [ModerationDecision.HIDE]: ModerationStatus.HIDDEN,
};

@Injectable()
export class ModerationService {
  constructor(
    private readonly db: DataSource,
    private readonly media: MediaReferenceService,
    private readonly presenter: ContentPresenter,
    private readonly discussions: DiscussionsService,
    private readonly outbox: OutboxService,
    @Inject(moderationConfig.KEY) private readonly config: ModerationConfig,
  ) {}

  async queue(user: GatewayUser, query: ReviewQueueQueryDto) {
    requireStaff(user);
    const { status, page, discussionRoomId } = query;
    const size = this.config.pageSize;
    const qb = this.db.getRepository(Discussion).createQueryBuilder('post').leftJoinAndSelect('post.media', 'media');
    if (discussionRoomId) qb.andWhere('post.discussionRoomId = :roomId', { roomId: discussionRoomId });
    const search = query.search?.trim().slice(0, LIMITS.SEARCH_MAX);
    if (search)
      qb.andWhere(new Brackets((w) => w
        .where('post.title ILIKE :search')
        .orWhere('CAST(post.authorId AS text) ILIKE :search')
        .orWhere((sub: SelectQueryBuilder<ObjectLiteral>) => `EXISTS ${sub.subQuery().select('1').from(DiscussionRevision, 'r')
          .where('r.discussionId = post.id').andWhere('r.revisionType = :pendingType')
          .andWhere('r.title ILIKE :search').getQuery()}`)), { search: `%${search}%`, pendingType: RevisionType.PENDING });

    const counts = Object.fromEntries(await Promise.all(valuesOf(ReviewQueueFilter).map(async (filter) =>
      [filter, await qb.clone().andWhere('post.moderationStatus IN (:...states)', { states: QUEUE_STATUSES[filter] }).getCount()],
    )));
    const [posts, total] = await qb
      .andWhere('post.moderationStatus IN (:...states)', { states: QUEUE_STATUSES[status] })
      .orderBy('post.createdAt', 'DESC').addOrderBy('post.id', 'ASC')
      .skip((page - 1) * size).take(size)
      .getManyAndCount();
    const ids = posts.map((p) => p.id);
    const m = this.db.manager;
    const [rooms, reviews, analyses, presented, drafts] = await Promise.all([
      ids.length ? m.findBy(DiscussionRoom, { id: In([...new Set(posts.map((p) => p.discussionRoomId))]) }) : ([] as DiscussionRoom[]),
      ids.length ? m.find(ModerationReview, { where: { entityId: In(ids) }, order: { createdAt: 'DESC' } }) : ([] as ModerationReview[]),
      this.latestAnalyses(m, posts),
      this.presenter.many(posts, user, ContentKind.DISCUSSION),
      Promise.all(posts.map((p) => (p.pendingRevision ? latestPendingRevision(m, p.id) : null))),
    ]);
    return {
      data: posts.map((post, index) => ({
        id: post.id,
        entityType: ContentKind.DISCUSSION,
        title: drafts[index]?.title ?? post.title,
        content: drafts[index]?.content ?? post.content,
        contentVersion: post.contentVersion,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
        author: presented[index].author,
        authorId: presented[index].authorId,
        isAnonymous: post.isAnonymous,
        discussionRoomId: post.discussionRoomId,
        roomName: rooms.find((r) => r.id === post.discussionRoomId)?.name ?? '',
        moderationStatus: post.moderationStatus,
        visibility: post.visibility,
        isRevision: post.pendingRevision,
        moderationNote: post.moderationNote,
        aiAnalysis: analyses.get(post.id) ?? null,
        media: post.media ?? [],
        reviews: reviews.filter((r) => r.entityId === post.id),
      })),
      counts,
      meta: { page, totalItems: total, totalPages: Math.ceil(total / size) },
    };
  }

  /** Kết quả AI mới nhất cho phiên bản hiện tại của từng bài viết. */
  private async latestAnalyses(m: EntityManager, posts: Discussion[]) {
    const result = new Map<string, { state: string; step7: unknown }>();
    if (!posts.length) return result;
    const jobs = await m.createQueryBuilder(AIModerationJob, 'j')
      .innerJoinAndSelect('j.moderationCase', 'c')
      .where('c.discussionId IN (:...ids)', { ids: posts.map((p) => p.id) })
      .orderBy('j.createdAt', 'DESC').addOrderBy('j.id', 'DESC')
      .getMany();
    const raw = await inferenceResults(m, jobs.map((j) => j.id));
    for (const post of posts) {
      const job = jobs.find((j) => j.moderationCase!.discussionId === post.id && j.contentVersion === post.contentVersion);
      if (job) result.set(post.id, { state: job.state, step7: raw.get(job.id)?.step7 ?? null });
    }
    return result;
  }

  async review(type: string, id: string, dto: ReviewContentDto, user: GatewayUser) {
    requireStaff(user);
    const actor = user.id!;
    if (type !== ContentKind.DISCUSSION) throw new BadRequestException('Only posts require approval');
    const note = dto.note?.trim() ?? '';
    if (dto.decision !== ModerationDecision.ALLOW && !note) throw new BadRequestException('Vui lòng nhập lý do xử lý');
    return this.db.transaction(async (m) => {
      const post = await lockPost(m, id, dto.decision === ModerationDecision.ALLOW);
      const draft = post.pendingRevision ? await latestPendingRevision(m, id) : null;
      if (
        (dto.expectedModerationStatus !== undefined && post.moderationStatus !== dto.expectedModerationStatus) ||
        post.contentVersion !== dto.expectedVersion ||
        (draft?.content ?? post.content) !== dto.expectedContent
      )
        throw new ConflictException('Content changed; reload before reviewing');

      const item = await openCaseFor(m, id, post.contentVersion);
      const revisionRejected = dto.decision !== ModerationDecision.ALLOW && !!draft && post.visibility;
      if (dto.decision === ModerationDecision.DELETE) {
        await this.discussions.deleteLockedPost(m, post);
      } else {
        if (dto.decision === ModerationDecision.ALLOW) {
          await this.media.validate((await m.findBy(DiscussionMedia, { discussionId: id })).map((a) => a.mediaId));
          if (draft) {
            post.title = draft.title;
            post.content = draft.content;
            await acceptProposedTags(m, id, draft.contentVersion, actor);
            await closePendingRevisions(m, id, RevisionType.PUBLISHED);
            post.pendingRevision = false;
          }
          post.moderationStatus = STATUS_AFTER_DECISION[dto.decision];
        } else if (draft && post.visibility) {
          // Từ chối bản sửa: bản đã đăng vẫn hiển thị.
          await rejectProposedTags(m, id, actor);
          await closePendingRevisions(m, id, RevisionType.REJECTED);
          post.pendingRevision = false;
          post.moderationStatus = ModerationStatus.APPROVED;
        } else {
          post.moderationStatus = STATUS_AFTER_DECISION[dto.decision];
        }
        post.visibility = visibilityOf(post.moderationStatus);
        post.moderationNote = note || null;
        await m.save(post);
      }
      await m.insert(ModerationReview, {
        moderationCaseId: item.id, entityId: id, contentVersion: post.contentVersion,
        decision: dto.decision, note, reviewerId: actor,
      });
      const resolved = await resolveCases(m, id, dto.decision === ModerationDecision.DELETE ? null : post.contentVersion);
      for (const c of resolved)
        await audit(m, { moderationCaseId: c.id, entityId: id, actorId: actor, action: AuditAction.CONTENT_REVIEWED, note: dto.decision });
      // Báo kết quả cho tác giả (không kèm danh tính kiểm duyệt viên).
      if (post.authorId !== actor)
        await this.outbox.event(m, 'discussion.moderated', {
          recipientId: post.authorId, discussionId: id, roomId: post.discussionRoomId, title: post.title,
          decision: dto.decision, isRevision: !!draft, revisionRejected, note: note || null,
        });
      return dto.decision === ModerationDecision.DELETE
        ? { id, deleted: true }
        : { id, moderationStatus: post.moderationStatus };
    });
  }
}
