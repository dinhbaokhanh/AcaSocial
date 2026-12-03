import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { DiscussionVote } from './entities/discussion-vote.entity';
import { CommentVote } from './entities/comment-vote.entity';
import { Discussion } from '../discussions/entities/discussion.entity';
import { Comment } from '../comments/entities/comment.entity';
import { CastVoteDto } from './dto/cast-vote.dto';
import { GatewayUser } from '../common/decorators/current-user.decorator';
import { authenticated, lockCommentPost, lockPost, requireOpen, requirePublic } from '../common/content-policy';
import { ContentKind, VoteType } from '../domain/discussion.constants';

type VoteEntity = typeof DiscussionVote | typeof CommentVote;

/** Cách khóa, bảng lượt bình chọn và bảng bộ đếm cho từng loại nội dung. */
const TARGETS: Record<ContentKind, {
  vote: VoteEntity;
  key: 'discussionId' | 'commentId';
  counter: typeof Discussion | typeof Comment;
  lock: (m: EntityManager, id: string) => Promise<{ post: Discussion; target: { authorId: string | null } }>;
}> = {
  [ContentKind.DISCUSSION]: {
    vote: DiscussionVote, key: 'discussionId', counter: Discussion,
    lock: async (m, id) => { const post = await lockPost(m, id); return { post, target: post }; },
  },
  [ContentKind.COMMENT]: {
    vote: CommentVote, key: 'commentId', counter: Comment,
    lock: async (m, id) => { const { post, comment } = await lockCommentPost(m, id); return { post, target: comment }; },
  },
};

@Injectable()
export class VotesService {
  constructor(private readonly db: DataSource) {}

  castVote(kind: ContentKind, id: string, user: GatewayUser, dto: CastVoteDto) {
    return this.setVote(kind, id, user, dto.voteType);
  }

  removeVote(kind: ContentKind, id: string, user: GatewayUser) {
    return this.setVote(kind, id, user, null);
  }

  /** POST đặt giá trị mong muốn, DELETE xóa lượt bình chọn; gửi lại nhiều lần đều an toàn. */
  private async setVote(kind: ContentKind, targetId: string, user: GatewayUser, voteType: VoteType | null) {
    const userId = authenticated(user);
    const target = TARGETS[kind];
    return this.db.transaction(async (m) => {
      const { post, target: content } = await target.lock(m, targetId);
      requireOpen(post);
      requirePublic(post);
      if (content.authorId === userId) throw new BadRequestException('You cannot vote on your own content');
      const key = { userId, [target.key]: targetId };
      const existing = await m.findOneBy(target.vote, key);
      if (voteType) await m.save(target.vote, m.create(target.vote, { ...existing, ...key, voteType }));
      else await m.delete(target.vote, key);
      const counts = await m.createQueryBuilder(target.vote, 'v')
        .select('count(*) FILTER (WHERE v.voteType = :up)::int', 'up')
        .addSelect('count(*) FILTER (WHERE v.voteType = :down)::int', 'down')
        .where(`v.${target.key} = :targetId`, { targetId, up: VoteType.UPVOTE, down: VoteType.DOWNVOTE })
        .getRawOne<{ up: number; down: number }>();
      await m.update(target.counter, targetId, { upvoteCount: counts!.up, downvoteCount: counts!.down });
      return { action: voteType ? 'voted' : 'unvoted', voteType, upvoteCount: counts!.up, downvoteCount: counts!.down };
    });
  }
}
