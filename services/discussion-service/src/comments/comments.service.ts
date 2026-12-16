import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { Comment } from './entities/comment.entity';
import { CommentRevision } from './entities/comment-revision.entity';
import { CommentHelpfulMark } from './entities/comment-helpful-mark.entity';
import { Discussion } from '../discussions/entities/discussion.entity';
import { CreateCommentDto } from './dto/create-comment.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';
import { FilterCommentDto } from './dto/filter-comment.dto';
import { GatewayUser } from '../common/decorators/current-user.decorator';
import {
  authenticated, lockCommentPost, lockPost, requireManager, requireOpen, requirePublic, requireReadable,
} from '../common/content-policy';
import { ContentPresenter } from '../common/content-presenter';
import { OutboxService } from '../events/outbox.service';
import { RoomsService } from '../rooms/rooms.service';
import { MentionService } from '../common/mention.service';
import { CommentSort, ContentKind, HelpfulMarkerRole, PostStatus } from '../domain/discussion.constants';
import { Role } from '../domain/roles';

const COMMENT_PREVIEW_LENGTH = 180;

/**
 * Vai trò của người dùng khi đánh dấu hữu ích một bình luận trong bài:
 * giảng viên ở mọi bài, hoặc tác giả của chính bài viết. Người khác không được đánh dấu.
 */
export function helpfulMarkerRole(post: Pick<Discussion, 'authorId'>, user: GatewayUser): HelpfulMarkerRole | null {
  if (!user.id) return null;
  if (user.role === Role.TEACHER) return HelpfulMarkerRole.TEACHER;
  if (user.id === post.authorId) return HelpfulMarkerRole.AUTHOR;
  return null;
}

@Injectable()
export class CommentsService {
  constructor(
    private readonly db: DataSource,
    private readonly outbox: OutboxService,
    private readonly presenter: ContentPresenter,
    private readonly rooms: RoomsService,
    private readonly mentions: MentionService,
  ) {}

  async create(discussionId: string, user: GatewayUser, dto: CreateCommentDto) {
    const authorId = authenticated(user);
    const saved = await this.db.transaction(async (m) => {
      const post = await lockPost(m, discussionId);
      requireOpen(post);
      requirePublic(post);
      await this.rooms.assertCanPost(post.discussionRoomId, user);
      const parent = dto.parentCommentId ? await m.findOneBy(Comment, { id: dto.parentCommentId }) : null;
      if (dto.parentCommentId && (!parent || parent.discussionId !== discussionId))
        throw new BadRequestException('Parent comment must exist in this discussion');
      const comment = await m.save(Comment, m.create(Comment, {
        discussionId,
        authorId,
        content: dto.content,
        parentCommentId: parent?.id ?? null,
        isAnonymous: dto.isAnonymous ?? false,
      }));
      await this.saveRevision(m, comment, authorId);
      await m.increment(Discussion, { id: discussionId }, 'commentCount', 1);
      const recipientId = parent?.authorId ?? post.authorId;
      if (recipientId && recipientId !== authorId)
        await this.outbox.event(m, 'comment.created', {
          commentId: comment.id, discussionId, discussionTitle: post.title, recipientId,
          actorId: comment.isAnonymous ? null : authorId, isAnonymous: comment.isAnonymous,
          commentPreview: comment.content.replace(/\s+/g, ' ').slice(0, COMMENT_PREVIEW_LENGTH),
        });
      await this.mentions.emit(m, comment.content, authorId, comment.isAnonymous, {
        entityType: ContentKind.COMMENT, entityId: comment.id, discussionId, discussionTitle: post.title,
      });
      return comment;
    });
    return this.presentOne(saved.id, user);
  }

  async findAllByDiscussion(discussionId: string, filter: FilterCommentDto, user: GatewayUser = { id: null, role: null }) {
    const post = await this.db.getRepository(Discussion).findOneBy({ id: discussionId });
    if (!post) throw new NotFoundException('Discussion not found');
    requireReadable(post, user);
    const { page = 1, limit = 20, sort, parentCommentId } = filter;
    const repo = this.db.getRepository(Comment);
    if (parentCommentId && !(await repo.findOne({ where: { id: parentCommentId, discussionId }, withDeleted: true })))
      throw new NotFoundException('Parent comment not found');

    const qb = repo.createQueryBuilder('c').withDeleted().where('c.discussionId = :discussionId', { discussionId });
    if (parentCommentId) qb.andWhere('c.parentCommentId = :parentCommentId', { parentCommentId });
    else qb.andWhere('c.parentCommentId IS NULL');
    // Bình luận đã xóa vẫn hiện làm nút thay thế khi còn phản hồi bên dưới.
    qb.andWhere((sub) => `(c.deletedAt IS NULL OR EXISTS ${sub.subQuery().select('1').from(Comment, 'child')
      .withDeleted().where('child.parentCommentId = c.id').getQuery()})`);
    // Bình luận được giảng viên đánh dấu hữu ích lên đầu, tiếp theo là bình luận được tác giả bài đánh dấu.
    const helpfulBy = (alias: string, param: string) => (sub: ReturnType<typeof qb.subQuery>) =>
      `EXISTS ${sub.select('1').from(CommentHelpfulMark, alias).where(`${alias}.commentId = c.id`)
        .andWhere(`${alias}.revokedAt IS NULL`).andWhere(`${alias}.markerRole = :${param}`).getQuery()}`;
    qb.addSelect(helpfulBy('ht', 'teacherRole')(qb.subQuery()), 'teacher_helpful')
      .addSelect(helpfulBy('ha', 'authorRole')(qb.subQuery()), 'author_helpful')
      .setParameters({ teacherRole: HelpfulMarkerRole.TEACHER, authorRole: HelpfulMarkerRole.AUTHOR })
      .orderBy('teacher_helpful', 'DESC')
      .addOrderBy('author_helpful', 'DESC');
    if (sort === CommentSort.MOST_VOTES)
      qb.addSelect('c.upvoteCount - c.downvoteCount', 'net_score').addOrderBy('net_score', 'DESC');
    qb.addOrderBy('c.createdAt', sort === CommentSort.OLDEST ? 'ASC' : 'DESC').addOrderBy('c.id', 'DESC');
    const [items, totalItems] = await qb.skip((page - 1) * limit).take(limit).getManyAndCount();

    const counts = items.length
      ? await repo.createQueryBuilder('r').withDeleted()
          .select('r.parentCommentId', 'parent').addSelect('count(*)::int', 'count')
          .where('r.parentCommentId IN (:...ids)', { ids: items.map((c) => c.id) })
          .groupBy('r.parentCommentId').getRawMany<{ parent: string; count: number }>()
      : [];
    const presented = await this.decorate(items, post, user);
    return {
      data: presented.map((item) => ({
        ...item,
        kind: item.parentCommentId ? 'reply' : 'comment',
        replyCount: counts.find((c) => c.parent === item.id)?.count ?? 0,
      })),
      meta: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
    };
  }

  async update(id: string, user: GatewayUser, dto: UpdateCommentDto) {
    authenticated(user);
    const saved = await this.db.transaction(async (m) => {
      const { post, comment } = await lockCommentPost(m, id);
      requireOpen(post);
      requireManager(comment.authorId, user);
      const contentChanged = dto.content !== undefined && dto.content !== comment.content;
      if (contentChanged) {
        comment.content = dto.content!;
        comment.contentVersion += 1;
      }
      if (dto.isAnonymous !== undefined) comment.isAnonymous = dto.isAnonymous;
      await m.save(comment);
      // Lượt đánh dấu hữu ích cũ vẫn giữ, nhưng được hiển thị là "cho phiên bản trước".
      if (contentChanged) await this.saveRevision(m, comment, user.id!);
      return comment;
    });
    return this.presentOne(saved.id, user);
  }

  /** Xóa bình luận (tác giả, hoặc kiểm duyệt viên/quản trị viên xóa tay bình luận vi phạm). */
  async remove(id: string, user: GatewayUser) {
    authenticated(user);
    await this.db.transaction(async (m) => {
      const { post, comment } = await lockCommentPost(m, id);
      requireOpen(post);
      requireManager(comment.authorId, user);
      await m.softDelete(Comment, { id });
      post.commentCount = Math.max(0, post.commentCount - 1);
      await m.save(post);
    });
    return { message: 'Comment deleted successfully' };
  }

  /** Đánh dấu bình luận là hữu ích. Tác giả bài chỉ giữ một dấu mỗi bài: dấu cũ bị gỡ khi đánh dấu bình luận khác. */
  async markHelpful(id: string, user: GatewayUser) {
    const markerId = authenticated(user);
    await this.db.transaction(async (m) => {
      const { post, comment } = await lockCommentPost(m, id);
      requireOpen(post);
      requirePublic(post);
      const role = helpfulMarkerRole(post, user);
      if (!role) throw new ForbiddenException('Only the post author or a teacher can mark comments as helpful');
      if (comment.authorId === markerId) throw new BadRequestException('You cannot mark your own comment');
      if (role === HelpfulMarkerRole.AUTHOR) {
        const others = await this.activeAuthorMarks(m, post.id, markerId);
        const moved = others.filter((mark) => mark.commentId !== id).map((mark) => mark.id);
        if (moved.length) await m.update(CommentHelpfulMark, { id: In(moved) }, { revokedAt: new Date() });
      }
      const previous = await m.findOne(CommentHelpfulMark, { where: { commentId: id, markerId }, lock: { mode: 'pessimistic_write' } });
      if (!previous)
        await m.insert(CommentHelpfulMark, {
          commentId: id, markerId, markerRole: role, commentVersion: comment.contentVersion,
        });
      else if (previous.revokedAt || previous.commentVersion !== comment.contentVersion)
        await m.update(CommentHelpfulMark, { id: previous.id }, {
          revokedAt: null, markerRole: role, commentVersion: comment.contentVersion, createdAt: new Date(),
        });
      // Chỉ thông báo khi lượt đánh dấu mới được bật, không thông báo lặp lại.
      if (!previous || previous.revokedAt)
        await this.outbox.event(m, 'comment.marked_helpful', {
          recipientId: comment.authorId, commentId: id, discussionId: post.id,
          discussionTitle: post.title, markerRole: role,
        });
    });
    return this.presentOne(id, user);
  }

  /** Gỡ đánh dấu hữu ích của chính người gọi. */
  async unmarkHelpful(id: string, user: GatewayUser) {
    const markerId = authenticated(user);
    await this.db.transaction(async (m) => {
      await lockCommentPost(m, id);
      await m.update(CommentHelpfulMark, { commentId: id, markerId, revokedAt: IsNull() }, { revokedAt: new Date() });
    });
    return this.presentOne(id, user);
  }

  private activeAuthorMarks(m: EntityManager, discussionId: string, markerId: string) {
    return m.createQueryBuilder(CommentHelpfulMark, 'mark')
      .innerJoin(Comment, 'c', 'c.id = mark.commentId')
      .where('c.discussionId = :discussionId', { discussionId })
      .andWhere('mark.markerId = :markerId', { markerId })
      .andWhere('mark.markerRole = :role', { role: HelpfulMarkerRole.AUTHOR })
      .andWhere('mark.revokedAt IS NULL')
      .getMany();
  }

  private saveRevision(m: EntityManager, comment: Comment, editorId: string) {
    return m.save(CommentRevision, m.create(CommentRevision, {
      commentId: comment.id, contentVersion: comment.contentVersion, content: comment.content, editedBy: editorId,
    }));
  }

  private async presentOne(id: string, user: GatewayUser) {
    const comment = await this.db.getRepository(Comment).findOneByOrFail({ id });
    const post = await this.db.getRepository(Discussion).findOneByOrFail({ id: comment.discussionId });
    return (await this.decorate([comment], post, user))[0];
  }

  /** Thêm thông tin quyền và trạng thái đánh dấu hữu ích vào danh sách bình luận của một bài. */
  private async decorate(items: Comment[], post: Discussion, user: GatewayUser) {
    const presented = await this.presenter.many(items, user, ContentKind.COMMENT);
    const marks = items.length
      ? await this.db.getRepository(CommentHelpfulMark).findBy({ commentId: In(items.map((c) => c.id)), revokedAt: IsNull() })
      : [];
    const role = helpfulMarkerRole(post, user);
    const authorMarks = role === HelpfulMarkerRole.AUTHOR
      ? await this.activeAuthorMarks(this.db.manager, post.id, user.id!)
      : [];
    const open = post.status !== PostStatus.CLOSED;
    return presented.map((item, index) => {
      const source = items[index];
      const own = marks.filter((mark) => mark.commentId === source.id);
      const current = (mark: CommentHelpfulMark) => mark.commentVersion === source.contentVersion;
      const author = own.find((mark) => mark.markerRole === HelpfulMarkerRole.AUTHOR);
      const teachers = own.filter((mark) => mark.markerRole === HelpfulMarkerRole.TEACHER);
      return {
        ...item,
        helpful: {
          author: author ? { outdated: !current(author) } : null,
          teacherCount: teachers.filter(current).length,
          outdatedTeacherCount: teachers.filter((mark) => !current(mark)).length,
          markedByMe: !!user.id && own.some((mark) => mark.markerId === user.id),
          movesAuthorMark: authorMarks.some((mark) => mark.commentId !== source.id),
        },
        canMarkHelpful: !!role && open && item.canInteract && !source.deletedAt && source.authorId !== user.id,
        canVote: item.canVote && open,
        canManage: item.canManage && open,
      };
    });
  }
}
