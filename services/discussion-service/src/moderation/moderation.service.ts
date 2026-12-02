import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource, In, IsNull } from 'typeorm';
import { AnswerAcceptance } from '../answers/answer.entity';
import { authenticated, lockPost } from '../common/content-policy';
import { GatewayUser } from '../common/decorators/current-user.decorator';
import { Discussion } from '../discussions/entities/discussion.entity';
import { DiscussionsService } from '../discussions/discussions.service';
import { DiscussionMedia } from '../discussions/entities/discussion-media.entity';
import { Tag } from '../tags/entities/tag.entity';
import { PostStatus } from '../discussions/enums/post-status.enum';
import { ReviewContentDto } from './moderation.dto';
import { ModerationReview } from './moderation.entity';
import type { Step7Result } from './step7-client';
import { RoomsService } from '../rooms/rooms.service';
import { Room } from '../rooms/room.entity';
import { MediaReferenceService } from '../common/media-reference.service';
import { ContentPresenter } from '../common/content-presenter';
import { TargetType } from '../votes/enums/target-type.enum';

export type ReviewTarget = 'discussion';

type AiAnalysis = {
  state: 'pending' | 'processing' | 'succeeded' | 'failed';
  step7: Step7Result | null;
};

@Injectable()
export class ModerationService {
  constructor(
    private readonly db: DataSource,
    private readonly rooms: RoomsService,
    private readonly media: MediaReferenceService,
    private readonly presenter: ContentPresenter,
    private readonly discussions: DiscussionsService,
  ) {}

  private async scope(user: GatewayUser) {
    authenticated(user);
    if (['admin', 'moderator'].includes(user.role ?? '')) return null;
    const ids = await this.rooms.managedRoomIds(user);
    if (!ids.length) throw new ForbiddenException('Room manager role required');
    return ids;
  }

  async queue(
    user: GatewayUser,
    status = 'pending',
    page = 1,
    roomId?: string,
    search = '',
  ) {
    const scope = await this.scope(user);
    if (!['pending', 'approved', 'hidden'].includes(status))
      throw new BadRequestException('Invalid status');
    const qb = this.db
      .getRepository(Discussion)
      .createQueryBuilder('post')
      .leftJoinAndSelect('post.media', 'media');
    if (scope) qb.andWhere('post.roomId IN (:...scope)', { scope });
    if (roomId) qb.andWhere('post.roomId = :roomId', { roomId });
    if (search.trim())
      qb.andWhere(
        "(post.title ILIKE :search OR post.pending_revision->>'title' ILIKE :search OR CAST(post.author_id AS text) ILIKE :search)",
        { search: '%' + search.trim().slice(0, 200) + '%' },
      );
    const counts: Record<string, number> = {};
    for (const state of ['pending', 'approved', 'hidden'])
      counts[state] = await qb
        .clone()
        .andWhere('post.moderationStatus = :state', { state })
        .getCount();
    const [posts, total] = await qb
      .andWhere('post.moderationStatus = :status', { status })
      .orderBy('post.createdAt', 'DESC')
      .addOrderBy('post.id', 'ASC')
      .skip((page - 1) * 30)
      .take(30)
      .getManyAndCount();
    const rooms = posts.length
      ? await this.db
          .getRepository(Room)
          .findBy({
            id: In([
              ...new Set(
                posts.map((p) => p.roomId).filter((id): id is string => !!id),
              ),
            ]),
          })
      : [];
    const reviews = posts.length
      ? await this.db
          .getRepository(ModerationReview)
          .find({
            where: {
              entityType: 'discussion',
              entityId: In(posts.map((p) => p.id)),
            },
            order: { createdAt: 'DESC' },
          })
      : [];
    const analyses = posts.length
      ? await this.db.query<(AiAnalysis & { postId: string })[]>(
          `SELECT DISTINCT ON (c.entity_id) c.entity_id AS "postId", j.state,
                    j.result->'step7' AS step7
             FROM unnest($1::uuid[], $2::integer[]) AS page(id, version)
             JOIN discussions p ON p.id = page.id AND p.content_version = page.version
               AND p.moderation_status = $3 AND p.deleted_at IS NULL
             JOIN moderation_cases c ON c.entity_id = page.id
               AND c.content_version = page.version AND c.entity_type = 'discussion'
             JOIN ai_moderation_jobs j ON j.case_id = c.id
               AND j.content_version = page.version
             WHERE j.title = CASE WHEN $3 = 'pending'
                 THEN COALESCE(p.pending_revision->>'title', p.title) ELSE p.title END
               AND j.content = CASE WHEN $3 = 'pending'
                 THEN COALESCE(p.pending_revision->>'content', p.content) ELSE p.content END
               AND (j.state IN ('succeeded', 'failed') OR
                 (j.state IN ('pending', 'processing') AND c.status IN ('open', 'claimed')))
             ORDER BY c.entity_id, j.created_at DESC, j.id DESC`,
          [posts.map((p) => p.id), posts.map((p) => p.contentVersion), status],
        )
      : [];
    const analysisByPost = new Map(
      analyses.map(({ postId, ...analysis }) => [postId, analysis]),
    );
    const presented = await this.presenter.many(
      posts,
      user,
      TargetType.DISCUSSION,
    );
    return {
      data: posts.map((post, index) => ({
        id: post.id,
        entityType: 'discussion',
        title:
          post.moderationStatus === 'pending'
            ? (post.pendingRevision?.title ?? post.title)
            : post.title,
        content:
          post.moderationStatus === 'pending'
            ? (post.pendingRevision?.content ?? post.content)
            : post.content,
        contentVersion: post.contentVersion,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
        author: presented[index].author,
        authorId: post.isAnonymous ? null : post.authorId,
        isAnonymous: post.isAnonymous,
        roomId: post.roomId,
        roomName: rooms.find((r) => r.id === post.roomId)?.name ?? 'Room cũ',
        moderationStatus: post.moderationStatus,
        visibility: post.visibility,
        isRevision:
          post.moderationStatus === 'pending' && !!post.pendingRevision,
        moderationNote: post.moderationNote,
        aiAnalysis: analysisByPost.get(post.id) ?? null,
        media:
          post.moderationStatus === 'pending' && post.pendingRevision
            ? post.pendingRevision.mediaIds.map((mediaId) => ({ mediaId }))
            : post.media,
        reviews: reviews.filter((r) => r.entityId === post.id),
      })),
      counts,
      meta: { page, totalItems: total, totalPages: Math.ceil(total / 30) },
    };
  }

  async review(
    type: ReviewTarget,
    id: string,
    dto: ReviewContentDto,
    user: GatewayUser,
  ) {
    const actor = authenticated(user);
    const scope = await this.scope(user);
    if (type !== 'discussion')
      throw new BadRequestException('Only posts require approval');
    const note = dto.note?.trim() ?? '';
    if (dto.decision !== 'allow' && !note)
      throw new BadRequestException('Vui lòng nhập lý do xử lý');
    return this.db.transaction(async (manager) => {
      const post = await lockPost(manager, id, dto.decision === 'allow');
      if (scope && (!post.roomId || !scope.includes(post.roomId)))
        throw new ForbiddenException('Room manager role required');
      if (
        post.moderationStatus !== (dto.expectedModerationStatus ?? 'pending') ||
        post.contentVersion !== dto.expectedVersion ||
        (post.moderationStatus === 'pending'
          ? (post.pendingRevision?.content ?? post.content)
          : post.content) !== dto.expectedContent
      )
        throw new ConflictException('Content changed; reload before reviewing');
      const draft =
        post.moderationStatus === 'pending' ? post.pendingRevision : null;
      if (dto.decision === 'delete') {
        await this.discussions.deleteLockedPost(manager, post);
      } else if (dto.decision === 'allow') {
        const attachments = draft
          ? draft.mediaIds
          : (await manager.findBy(DiscussionMedia, { discussionId: id })).map(
              (a) => a.mediaId,
            );
        await this.media.validate(attachments);
        if (draft) {
          const tags = await manager.findBy(Tag, { id: In(draft.tagIds) });
          if (
            tags.length !== draft.tagIds.length ||
            tags.some((t) => t.status !== 'active')
          )
            throw new BadRequestException('Thẻ chủ đề không còn khả dụng');
          const full = await manager.findOneOrFail(Discussion, {
            where: { id },
            relations: ['tags'],
          });
          const affected = [
            ...new Set([...full.tags.map((t) => t.id), ...draft.tagIds]),
          ].sort();
          if (affected.length)
            await manager.query(
              'SELECT id FROM tags WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
              [affected],
            );
          for (const tagId of affected) {
            const delta =
              Number(draft.tagIds.includes(tagId)) -
              Number(full.tags.some((t) => t.id === tagId));
            if (delta)
              await manager.query(
                'UPDATE tags SET usage_count = GREATEST(usage_count + $1, 0) WHERE id = $2',
                [delta, tagId],
              );
          }
          post.title = draft.title;
          post.content = draft.content;
          post.isAnonymous = draft.isAnonymous;
          post.tags = tags;
          await manager.delete(DiscussionMedia, { discussionId: id });
          if (attachments.length)
            await manager.insert(
              DiscussionMedia,
              attachments.map((mediaId, sortOrder) => ({
                discussionId: id,
                mediaId,
                sortOrder,
              })),
            );
          post.pendingRevision = null;
        }
        post.moderationStatus = 'approved';
        post.visibility = 'visible';
      } else if (draft && post.visibility === 'visible') {
        // Rejection affects the proposed revision; the published version remains readable.
        post.moderationStatus = 'approved';
      } else {
        post.moderationStatus = 'hidden';
        post.visibility = 'hidden';
      }
<<<<<<< HEAD
      if ((dto.decision === 'allow' && draft) || post.visibility === 'hidden') {
        await manager.update(
          AnswerAcceptance,
          { discussionId: id, revokedAt: IsNull() },
          {
            revokedAt: new Date(),
            revokedBy: actor,
            revokeReason: draft ? 'question_edited' : 'moderation_hidden',
          },
        );
        post.acceptedAnswerId = null;
        post.acceptedCommentId = null;
        if (post.status === PostStatus.SOLVED) post.status = PostStatus.OPEN;
      }
      post.moderationNote = dto.note?.trim() ?? '';
      await manager.save(post);
=======
      if (dto.decision !== 'delete') {
        post.moderationNote = note;
        await manager.save(post);
      }
>>>>>>> 23fb634c (Cap nhat giao dien, kiem duyet va thong bao)
      const [aiRun] = await manager.query(`SELECT r.id FROM ai_inference_runs r JOIN ai_moderation_jobs j ON j.id=r.id
        WHERE r.entity_id=$1 AND r.content_version=$2 AND j.state='succeeded' ORDER BY r.created_at DESC LIMIT 1`, [id, post.contentVersion]);
      await manager.save(
        ModerationReview,
        manager.create(ModerationReview, {
          entityType: 'discussion',
          entityId: id,
          contentVersion: post.contentVersion,
          decision: dto.decision,
          reasonCodes: [],
          note,
          reviewerId: actor,
          relatedAiRunId: aiRun?.id ?? null,
        }),
      );
      await manager.query(`UPDATE moderation_cases SET status='resolved',resolved_at=now(),resolution_action=$3,resolution_note=$4
        WHERE entity_type='discussion' AND entity_id=$1 AND (content_version=$2 OR $3='delete')
          AND status IN ('open','claimed')`, [id, post.contentVersion, dto.decision, note]);
      await manager.query(`UPDATE content_reports SET status='resolved' WHERE case_id IN
        (SELECT id FROM moderation_cases WHERE entity_type='discussion' AND entity_id=$1
          AND (content_version=$2 OR $3::boolean) AND status='resolved')`, [id, post.contentVersion, dto.decision === 'delete']);
      return dto.decision === 'delete' ? { id, deleted: true } : { id, moderationStatus: post.moderationStatus };
    });
  }
}
