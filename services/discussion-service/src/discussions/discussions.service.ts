import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { Discussion } from './entities/discussion.entity';
import { DiscussionMedia } from './entities/discussion-media.entity';
import { Tag } from '../tags/entities/tag.entity';
import { DiscussionTagAssignment } from '../tags/entities/discussion-tag-assignment.entity';
import { CreateDiscussionDto } from './dto/create-discussion.dto';
import { UpdateDiscussionDto } from './dto/update-discussion.dto';
import { FilterDiscussionDto } from './dto/filter-discussion.dto';
import { SuggestTagsDto } from './dto/tag-suggestion.dto';
import { GatewayUser } from '../common/decorators/current-user.decorator';
import {
  authenticated, isStaff, lockPost, lockRoomForWrite, requireManager, requireOpen, requireReadable, requireStaff,
} from '../common/content-policy';
import { ContentPresenter } from '../common/content-presenter';
import { MediaReferenceService } from '../common/media-reference.service';
import { AcademicReferenceService } from '../common/academic-reference.service';
import { AiTaggingService, AiTagSuggestion } from '../common/ai-tagging.service';
import { OutboxService } from '../events/outbox.service';
import { RoomsService } from '../rooms/rooms.service';
import { enqueueDiscussionAnalysis } from '../moderation/enqueue-analysis';
import { moderationConfig, type ModerationConfig } from '../config/moderation.config';
import {
  ContentKind, DiscussionSort, ModerationStatus, PostStatus, RevisionType, visibilityOf,
} from '../domain/discussion.constants';
import { ACTIVE_TAG_ASSIGNMENT_STATUSES } from '../domain/tag.constants';
import { ACADEMIC_ROOM_TYPES } from '../domain/room.constants';
import { isOneOf } from '../domain/enum.util';
import {
  activeTagsByDiscussion, pendingTagIds, proposeTags, releaseUsage, replaceActiveTags, requireTags,
} from '../tags/tag-assignments';
import { closePendingRevisions, latestPendingRevision, saveRevision } from './revisions';

const guest: GatewayUser = { id: null, role: null };

@Injectable()
export class DiscussionsService {
  constructor(
    private readonly db: DataSource,
    private readonly outbox: OutboxService,
    private readonly presenter: ContentPresenter,
    private readonly media: MediaReferenceService,
    private readonly rooms: RoomsService,
    private readonly academic: AcademicReferenceService,
    private readonly ai: AiTaggingService,
    @Inject(moderationConfig.KEY) private readonly moderation: ModerationConfig,
  ) {}

  /** Gợi ý tag cho bài đang soạn: tagId do ai-service trả về được đối chiếu với bảng Tag. */
  async suggestTags(user: GatewayUser, dto: SuggestTagsDto) {
    authenticated(user);
    const result = await this.ai.suggest(dto.title, dto.content);
    if (!result) return { available: false, model: null, status: null, tags: [], related: [] };
    const ids = [...new Set([...result.tags, ...result.related].map((t) => t.tagId).filter((id): id is string => !!id))];
    const found = ids.length ? await this.db.getRepository(Tag).findBy({ id: In(ids) }) : [];
    const resolve = (list: AiTagSuggestion[]) =>
      list.flatMap((s) => {
        const tag = found.find((t) => t.id === s.tagId);
        return tag ? [{ tag, topicId: s.topicId, score: s.score, source: s.source }] : [];
      });
    return {
      available: true,
      model: result.model,
      status: result.status,
      tags: resolve(result.tags),
      related: resolve(result.related),
    };
  }

  private get shouldQueueModerationAnalysis(): boolean {
    return this.moderation.localModerationEnabled || Boolean(this.moderation.externalModerationUrl);
  }

  async create(user: GatewayUser, dto: CreateDiscussionDto) {
    const authorId = authenticated(user);
    await this.media.validate(dto.mediaIds, authorId);
    const selected = dto.majorCourseId ? await this.academic.context(dto.majorCourseId) : null;
    const { room, binding, requiresApproval } = await this.rooms.assertCanPost(dto.discussionRoomId, user);
    const tagIds = [...new Set(dto.tagIds ?? [])];
    if (isOneOf(ACADEMIC_ROOM_TYPES, room.roomType) && !tagIds.length)
      throw new BadRequestException('At least one tag is required in major and course rooms');
    if (selected && binding?.majorId && selected.majorId !== binding.majorId)
      throw new BadRequestException('Selected course does not belong to the room major');
    if (selected && binding?.majorCourseId && selected.majorCourseId !== binding.majorCourseId)
      throw new BadRequestException('Course room fixes the academic context');
    const aiChoices = new Set((dto.aiTags ?? []).map((t) => t.tagId).filter((tagId) => tagIds.includes(tagId)));

    const id = await this.db.transaction(async (m) => {
      await lockRoomForWrite(m, room.id);
      await requireTags(m, tagIds);
      const moderationStatus = requiresApproval ? ModerationStatus.HELD : ModerationStatus.PENDING;
      const post = await m.save(Discussion, m.create(Discussion, {
        discussionRoomId: room.id,
        title: dto.title,
        content: dto.content,
        authorId,
        isAnonymous: dto.isAnonymous ?? false,
        moderationStatus,
        visibility: visibilityOf(moderationStatus),
        majorId: selected?.majorId ?? binding?.majorId ?? null,
        majorCourseId: selected?.majorCourseId ?? binding?.majorCourseId ?? null,
      }));
      await this.attach(m, post.id, dto.mediaIds ?? []);
      await replaceActiveTags(m, post.id, tagIds, undefined, aiChoices);
      await saveRevision(m, {
        discussionId: post.id, contentVersion: post.contentVersion, title: post.title, content: post.content,
        revisionType: RevisionType.PUBLISHED, editedBy: authorId,
      });
      if (this.shouldQueueModerationAnalysis) await enqueueDiscussionAnalysis(m, post);
      await this.outbox.event(m, 'discussion.created', { discussionId: post.id, title: post.title, recipientId: authorId });
      return post.id;
    });
    return this.findOne(id, user, false);
  }

  async findAll(filter: FilterDiscussionDto, user: GatewayUser = guest) {
    const { page = 1, limit = 20, status, tagIds, authorId, sort, search } = filter;
    const qb = this.db.getRepository(Discussion).createQueryBuilder('d').leftJoinAndSelect('d.media', 'media');
    if (!isStaff(user)) qb.andWhere('(d.visibility = true OR d.authorId = :viewer)', { viewer: user.id });
    if (filter.discussionRoomId) qb.andWhere('d.discussionRoomId = :roomId', { roomId: filter.discussionRoomId });
    if (status) qb.andWhere('d.status = :status', { status });
    if (authorId) {
      qb.andWhere('d.authorId = :authorId', { authorId });
      if (authorId !== user.id) qb.andWhere('d.isAnonymous = false');
    }
    if (search) qb.andWhere('d.title ILIKE :search', { search: `%${search}%` });
    if (tagIds?.length)
      qb.andWhere((sub) => `EXISTS ${sub.subQuery().select('1').from(DiscussionTagAssignment, 'a')
        .where('a.discussionId = d.id').andWhere('a.tagId IN (:...tagIds)')
        .andWhere('a.status IN (:...activeTagStatuses)').getQuery()}`,
      { tagIds, activeTagStatuses: ACTIVE_TAG_ASSIGNMENT_STATUSES });
    if (sort === DiscussionSort.MOST_VOTES)
      qb.addSelect('d.upvoteCount - d.downvoteCount', 'net_score').orderBy('net_score', 'DESC');
    else if (sort === DiscussionSort.MOST_COMMENTS) qb.orderBy('d.commentCount', 'DESC');
    qb.addOrderBy('d.createdAt', sort === DiscussionSort.OLDEST ? 'ASC' : 'DESC').addOrderBy('d.id', 'DESC');
    const [items, totalItems] = await qb.skip((page - 1) * limit).take(limit).getManyAndCount();
    return {
      data: await this.present(items, user),
      meta: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
    };
  }

  async findOne(id: string, user: GatewayUser = guest, countView = true) {
    const repo = this.db.getRepository(Discussion);
    const post = await repo.findOne({ where: { id }, relations: { media: true } });
    if (!post) throw new NotFoundException('Discussion not found');
    requireReadable(post, user);
    if (countView) await repo.increment({ id }, 'viewCount', 1);
    const [result] = await this.present([post], user);
    return result;
  }

  /** Thêm tag có hiệu lực và (với tác giả/kiểm duyệt viên) bản sửa chờ duyệt vào dữ liệu trả về. */
  private async present(posts: Discussion[], user: GatewayUser) {
    const m = this.db.manager;
    const [presented, tags] = await Promise.all([
      this.presenter.many(posts, user, ContentKind.DISCUSSION),
      activeTagsByDiscussion(m, posts.map((p) => p.id)),
    ]);
    return Promise.all(presented.map(async (item, index) => {
      const post = posts[index];
      const mayReadDraft = post.pendingRevision && (post.authorId === user.id || isStaff(user));
      const draft = mayReadDraft ? await latestPendingRevision(m, post.id) : null;
      return {
        ...item,
        tags: tags.get(post.id) ?? [],
        pendingDraft: draft
          ? {
              contentVersion: draft.contentVersion,
              title: draft.title,
              content: draft.content,
              tagIds: await pendingTagIds(m, post.id),
            }
          : null,
      };
    }));
  }

  async update(id: string, user: GatewayUser, dto: UpdateDiscussionDto) {
    authenticated(user);
    await this.media.validate(dto.mediaIds, user.id!);
    const tagIds = dto.tagIds === undefined ? undefined : [...new Set(dto.tagIds)];
    await this.db.transaction(async (m) => {
      const post = await lockPost(m, id);
      requireManager(post.authorId, user);
      requireOpen(post);
      const policy = await this.rooms.assertCanPost(post.discussionRoomId, { id: post.authorId, role: user.role });
      if ((post.pendingRevision && dto.expectedVersion === undefined) ||
        (dto.expectedVersion !== undefined && post.contentVersion !== dto.expectedVersion))
        throw new ConflictException('Discussion changed; reload');
      if (tagIds !== undefined) await requireTags(m, tagIds);
      if (tagIds?.length === 0 && isOneOf(ACADEMIC_ROOM_TYPES, policy.room.roomType))
        throw new BadRequestException('At least one tag is required in major and course rooms');

      // Tệp đính kèm và chế độ ẩn danh không thuộc nội dung được kiểm duyệt: áp dụng ngay.
      if (dto.isAnonymous !== undefined) post.isAnonymous = dto.isAnonymous;
      if (dto.mediaIds !== undefined) await this.attach(m, id, dto.mediaIds);

      const draft = post.pendingRevision ? await latestPendingRevision(m, id) : null;
      const contentChanged =
        (dto.title !== undefined && dto.title !== (draft?.title ?? post.title)) ||
        (dto.content !== undefined && dto.content !== (draft?.content ?? post.content)) ||
        tagIds !== undefined;

      if (contentChanged && (policy.requiresApproval || post.pendingRevision) && post.visibility) {
        // Bài đang hiển thị trong phòng cần duyệt: bản sửa chờ duyệt, bản đã đăng vẫn hiển thị.
        const nextTags = tagIds
          ?? (draft ? await pendingTagIds(m, id) : (await activeTagsByDiscussion(m, [id])).get(id)!.map((t) => t.id));
        const title = dto.title ?? draft?.title ?? post.title;
        const content = dto.content ?? draft?.content ?? post.content;
        await closePendingRevisions(m, id, RevisionType.SUPERSEDED);
        post.contentVersion += 1;
        post.pendingRevision = true;
        post.moderationStatus = ModerationStatus.PENDING;
        post.visibility = visibilityOf(post.moderationStatus);
        post.moderationNote = null;
        await saveRevision(m, {
          discussionId: id, contentVersion: post.contentVersion, title, content,
          revisionType: RevisionType.PENDING, editedBy: user.id!,
        });
        await proposeTags(m, id, nextTags);
        await m.save(post);
        if (this.shouldQueueModerationAnalysis)
          await enqueueDiscussionAnalysis(m, { id, contentVersion: post.contentVersion, title, content });
        return;
      }

      if (contentChanged) {
        if (dto.title !== undefined) post.title = dto.title;
        if (dto.content !== undefined) post.content = dto.content;
        post.contentVersion += 1;
        if (tagIds !== undefined) await replaceActiveTags(m, id, tagIds);
        // Bài chưa hiển thị (đang giữ hoặc đã ẩn) sau khi sửa quay lại hàng chờ duyệt.
        post.moderationStatus = policy.requiresApproval || !post.visibility ? ModerationStatus.HELD : ModerationStatus.PENDING;
        post.visibility = visibilityOf(post.moderationStatus);
        post.pendingRevision = false;
        post.moderationNote = null;
        await closePendingRevisions(m, id, RevisionType.SUPERSEDED);
        await saveRevision(m, {
          discussionId: id, contentVersion: post.contentVersion, title: post.title, content: post.content,
          revisionType: RevisionType.PUBLISHED, editedBy: user.id!,
        });
      }
      await m.save(post);
      if (contentChanged && this.shouldQueueModerationAnalysis) await enqueueDiscussionAnalysis(m, post);
    });
    return this.findOne(id, user, false);
  }

  async remove(id: string, user: GatewayUser) {
    authenticated(user);
    await this.db.transaction(async (m) => {
      const post = await lockPost(m, id);
      requireManager(post.authorId, user);
      await this.deleteLockedPost(m, post);
    });
    return { message: 'Discussion deleted successfully' };
  }

  private async deleteLockedPost(m: EntityManager, post: Discussion) {
    await releaseUsage(m, post.id);
    await m.softDelete(Discussion, { id: post.id });
    await this.outbox.event(m, 'content.deleted', {
      entityType: ContentKind.DISCUSSION,
      entityId: post.id,
      roomId: post.discussionRoomId,
    });
  }

  async setStatus(id: string, user: GatewayUser, status: PostStatus) {
    requireStaff(user);
    await this.db.transaction(async (m) => {
      const post = await lockPost(m, id);
      post.status = status;
      await m.save(post);
    });
    return this.findOne(id, user, false);
  }

  private async attach(m: EntityManager, discussionId: string, ids: string[]) {
    await m.delete(DiscussionMedia, { discussionId });
    if (ids.length)
      await m.insert(DiscussionMedia, ids.map((mediaId, sortOrder) => ({ discussionId, mediaId, sortOrder })));
  }
}
