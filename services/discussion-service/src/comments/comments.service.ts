import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Comment } from './entities/comment.entity';
import { CommentRevision } from './entities/comment-revision.entity';
import { Discussion } from '../discussions/entities/discussion.entity';
import { CreateCommentDto } from './dto/create-comment.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';
import { FilterCommentDto } from './dto/filter-comment.dto';
import { GatewayUser } from '../common/decorators/current-user.decorator';
import {
  authenticated,
  requireReadable,
  requireApproved,
  lockCommentPost,
  lockPost,
  requireManager,
  requireOpen,
} from '../common/content-policy';
import { ContentPresenter } from '../common/content-presenter';
import { OutboxService } from '../events/outbox.service';
import { TargetType } from '../votes/enums/target-type.enum';
import { PostStatus } from '../discussions/enums/post-status.enum';
import { RoomsService } from '../rooms/rooms.service';
import { MentionService } from '../common/mention.service';

type HelpfulRow = {
  comment_id: string;
  marker_id: string;
  marker_role: 'author' | 'teacher';
  comment_version: number;
};

/**
 * Vai trò của người dùng khi đánh dấu hữu ích một bình luận trong bài:
 * giảng viên ở mọi bài, hoặc tác giả của chính bài viết. Người khác không được đánh dấu.
 */
export function helpfulMarkerRole(
  post: Pick<Discussion, 'authorId'>,
  user: GatewayUser,
): 'author' | 'teacher' | null {
  if (!user.id) return null;
  if (user.role === 'teacher') return 'teacher';
  if (user.id === post.authorId) return 'author';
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
      requireApproved(post);
      if (post.roomId) await this.rooms.assertCanPost(post.roomId, user);
      const parent = dto.parentCommentId
        ? await m.findOneBy(Comment, { id: dto.parentCommentId })
        : null;
      if (
        dto.parentCommentId &&
        (!parent || parent.discussionId !== discussionId)
      )
        throw new BadRequestException(
          'Parent comment must exist in this discussion',
        );
      const comment = await m.save(
        Comment,
        m.create(Comment, {
          discussionId,
          moderationStatus: 'approved', visibility: 'visible',
          authorId,
          content: dto.content,
          parentCommentId: parent?.id ?? null,
          isAnonymous: dto.isAnonymous ?? false,
        }),
      );
      await this.saveRevision(m, comment, authorId);
      await m.increment(Discussion, { id: discussionId }, 'commentCount', 1);
      const recipientId = parent?.authorId ?? post.authorId;
      if (recipientId !== authorId) await this.outbox.event(m, 'comment.created', {
        commentId: comment.id, discussionId, discussionTitle: post.title, recipientId,
        actorId: comment.isAnonymous ? null : authorId, isAnonymous: comment.isAnonymous,
        commentPreview: comment.content.replace(/\s+/g, ' ').slice(0, 180),
      });
      await this.mentions.emit(m, comment.content, authorId, {
        entityType: 'comment', entityId: comment.id, discussionId, discussionTitle: post.title,
      });
      return comment;
    });
    return this.presentOne(saved.id, user);
  }
  async findAllByDiscussion(
    discussionId: string,
    filter: FilterCommentDto,
    user: GatewayUser = { id: null, role: null },
  ) {
    const post = await this.db
      .getRepository(Discussion)
      .findOneBy({ id: discussionId });
    if (!post) throw new NotFoundException('Discussion not found');
    requireReadable(post, user);
    const { page = 1, limit = 20, sort, parentCommentId } = filter;
    if (
      parentCommentId &&
      !(await this.db
        .getRepository(Comment)
        .findOne({
          where: { id: parentCommentId, discussionId },
          withDeleted: true,
        }))
    )
      throw new NotFoundException('Parent comment not found');
    const qb = this.db
      .getRepository(Comment)
      .createQueryBuilder('c')
      .withDeleted()
      .where('c.discussionId = :discussionId', { discussionId });
    if (parentCommentId)
      qb.andWhere('c.parentCommentId = :parentCommentId', { parentCommentId });
    else qb.andWhere('c.parentCommentId IS NULL');
    qb.andWhere(
      '(c.deletedAt IS NULL OR EXISTS (SELECT 1 FROM comments child WHERE child.parent_comment_id = c.id))',
    );
    // Bình luận được giảng viên đánh dấu hữu ích lên đầu, tiếp theo là bình luận được tác giả bài đánh dấu.
    qb.addSelect(
      `EXISTS (SELECT 1 FROM comment_helpful_marks hm WHERE hm.comment_id = c.id AND hm.revoked_at IS NULL AND hm.marker_role = 'teacher')`,
      'teacher_helpful',
    )
      .addSelect(
        `EXISTS (SELECT 1 FROM comment_helpful_marks hm WHERE hm.comment_id = c.id AND hm.revoked_at IS NULL AND hm.marker_role = 'author')`,
        'author_helpful',
      )
      .orderBy('teacher_helpful', 'DESC')
      .addOrderBy('author_helpful', 'DESC');
    if (sort === 'most_votes')
      qb.addSelect('c.upvoteCount - c.downvoteCount', 'net_score').addOrderBy(
        'net_score',
        'DESC',
      );
    qb.addOrderBy('c.createdAt', sort === 'oldest' ? 'ASC' : 'DESC').addOrderBy(
      'c.id',
      'DESC',
    );
    const [items, totalItems] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    const counts: { parent: string; count: number }[] = items.length
      ? await this.db.query(
          'SELECT parent_comment_id AS parent, count(*)::int AS count FROM comments WHERE parent_comment_id = ANY($1::uuid[]) GROUP BY parent_comment_id',
          [items.map((c) => c.id)],
        )
      : [];
    const presented = await this.decorate(items, post, user);
    return {
      data: presented.map((item) => ({
        ...item,
        kind: item.parentCommentId ? 'reply' : 'comment',
        replyCount: counts.find((c) => c.parent === item.id)?.count ?? 0,
      })),
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.ceil(totalItems / limit),
      },
    };
  }
  async update(id: string, user: GatewayUser, dto: UpdateCommentDto) {
    authenticated(user);
    const saved = await this.db.transaction(async (m) => {
      const { post, comment } = await lockCommentPost(m, id);
      requireOpen(post);
      requireManager(comment.authorId, user);
      const contentChanged =
        dto.content !== undefined && dto.content !== comment.content;
      if (contentChanged) {
        comment.content = dto.content!;
        comment.contentVersion += 1;
        comment.moderationStatus = 'approved';
        comment.visibility = 'visible';
      }
      if (dto.isAnonymous !== undefined) comment.isAnonymous = dto.isAnonymous;
      await m.save(comment);
      // Lượt đánh dấu hữu ích cũ vẫn giữ, nhưng được hiển thị là "cho phiên bản trước".
      if (contentChanged) await this.saveRevision(m, comment, user.id!);
      return comment;
    });
    return this.presentOne(saved.id, user);
  }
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

  /** Đánh dấu bình luận là hữu ích. Gọi lại khi đã đánh dấu thì không tạo thêm bản ghi. */
  async markHelpful(id: string, user: GatewayUser) {
    const markerId = authenticated(user);
    await this.db.transaction(async (m) => {
      const { post, comment } = await lockCommentPost(m, id);
      requireOpen(post);
      requireApproved(post);
      const role = helpfulMarkerRole(post, user);
      if (!role)
        throw new ForbiddenException(
          'Only the post author or a teacher can mark comments as helpful',
        );
      if (comment.authorId === markerId)
        throw new BadRequestException('You cannot mark your own comment');
      if (comment.visibility !== 'visible')
        throw new BadRequestException('Comment is not visible');
      const [previous] = await m.query<{ revoked_at: Date | null }[]>(
        'SELECT revoked_at FROM comment_helpful_marks WHERE comment_id = $1 AND marker_id = $2',
        [id, markerId],
      );
      await m.query(
        `INSERT INTO comment_helpful_marks (comment_id, discussion_id, marker_id, marker_role, comment_version)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (comment_id, marker_id) DO UPDATE
           SET revoked_at = NULL, marker_role = EXCLUDED.marker_role,
               comment_version = EXCLUDED.comment_version, created_at = now()
           WHERE comment_helpful_marks.revoked_at IS NOT NULL
              OR comment_helpful_marks.comment_version <> EXCLUDED.comment_version`,
        [id, post.id, markerId, role, comment.contentVersion],
      );
      // Chỉ thông báo khi lượt đánh dấu mới được bật, không thông báo lặp lại.
      if (!previous || previous.revoked_at)
        await this.outbox.event(m, 'comment.marked_helpful', {
          recipientId: comment.authorId,
          commentId: id,
          discussionId: post.id,
          discussionTitle: post.title,
          markerRole: role,
        });
    });
    return this.presentOne(id, user);
  }

  /** Gỡ đánh dấu hữu ích của chính người gọi. */
  async unmarkHelpful(id: string, user: GatewayUser) {
    const markerId = authenticated(user);
    await this.db.transaction(async (m) => {
      await lockCommentPost(m, id);
      await m.query(
        'UPDATE comment_helpful_marks SET revoked_at = now() WHERE comment_id = $1 AND marker_id = $2 AND revoked_at IS NULL',
        [id, markerId],
      );
    });
    return this.presentOne(id, user);
  }

  private saveRevision(m: EntityManager, comment: Comment, editorId: string) {
    return m.save(
      CommentRevision,
      m.create(CommentRevision, {
        commentId: comment.id,
        contentVersion: comment.contentVersion,
        content: comment.content,
        editedBy: editorId,
      }),
    );
  }

  private async presentOne(id: string, user: GatewayUser) {
    const comment = await this.db.getRepository(Comment).findOneByOrFail({ id });
    const post = await this.db
      .getRepository(Discussion)
      .findOneByOrFail({ id: comment.discussionId });
    return (await this.decorate([comment], post, user))[0];
  }

  /** Thêm thông tin quyền và trạng thái đánh dấu hữu ích vào danh sách bình luận của một bài. */
  private async decorate(items: Comment[], post: Discussion, user: GatewayUser) {
    const presented = await this.presenter.many(items, user, TargetType.COMMENT);
    const marks: HelpfulRow[] = items.length
      ? await this.db.query(
          'SELECT comment_id, marker_id, marker_role, comment_version FROM comment_helpful_marks WHERE comment_id = ANY($1::uuid[]) AND revoked_at IS NULL',
          [items.map((c) => c.id)],
        )
      : [];
    const role = helpfulMarkerRole(post, user);
    const open = post.status !== PostStatus.CLOSED;
    return presented.map((item, index) => {
      const source = items[index];
      const own = marks.filter((mark) => mark.comment_id === source.id);
      const current = (mark: HelpfulRow) =>
        mark.comment_version === source.contentVersion;
      const author = own.find((mark) => mark.marker_role === 'author');
      const teachers = own.filter((mark) => mark.marker_role === 'teacher');
      return {
        ...item,
        helpful: {
          author: author ? { outdated: !current(author) } : null,
          teacherCount: teachers.filter(current).length,
          outdatedTeacherCount: teachers.filter((mark) => !current(mark)).length,
          markedByMe: !!user.id && own.some((mark) => mark.marker_id === user.id),
        },
        canMarkHelpful:
          !!role &&
          open &&
          item.canInteract &&
          !source.deletedAt &&
          source.visibility === 'visible' &&
          source.authorId !== user.id,
        canVote: item.canVote && open,
        canManage: item.canManage && open,
      };
    });
  }
}
