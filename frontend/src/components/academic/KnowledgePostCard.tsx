import Link from 'next/link';
import type { Discussion } from '@/types';
import { ROUTES } from '@/lib/constants';
import { VotePill } from './VotePill';
import { TopicChip } from './TopicChip';
import { StatusBadge } from './StatusBadge';
import { Avatar } from '@/components/ui/Avatar';
import { FacultyBadge } from './FacultyBadge';
import styles from './KnowledgePostCard.module.css';

export type PostCardVariant = 'default' | 'compact' | 'featured';

interface KnowledgePostCardProps {
  discussion: Discussion;
  variant?: PostCardVariant;
  /** Whether the current user is authenticated (for vote interaction) */
  isAuthenticated?: boolean;
}

function formatRelativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60)   return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24)     return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 30)      return `${days} ngày trước`;
  const months = Math.floor(days / 30);
  if (months < 12)    return `${months} tháng trước`;
  return `${Math.floor(months / 12)} năm trước`;
}

function stripMarkdown(text: string): string {
  return text
    .replace(/#{1,6}\s/g, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/`{1,3}[^`]*`{1,3}/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\n+/g, ' ')
    .trim()
}

export function KnowledgePostCard({
  discussion,
  variant = 'default',
  isAuthenticated = false,
}: KnowledgePostCardProps) {
  const {
    id,
    title,
    content,
    status,
    upvoteCount,
    downvoteCount,
    commentCount,
    viewCount,
    tags,
    createdAt,
    author,
    isAnonymous,
    myVote,
  } = discussion;

  const isCompact  = variant === 'compact';
  const isFeatured = variant === 'featured';

  return (
    <article
      className={[
        styles.card,
        isFeatured ? styles.featured : '',
        isCompact  ? styles.compact  : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Vote + answer count column */}
      {!isCompact && (
        <div className={styles.voteCol}>
          <VotePill
            targetType="discussion"
            targetId={id}
            upvoteCount={upvoteCount}
            downvoteCount={downvoteCount}
            myVote={myVote}
            orientation="vertical"
            disabled={!isAuthenticated}
          />
          <div
            className={[
              styles.answerCount,
              commentCount === 0 ? styles.answerCountEmpty : '',
            ]
              .filter(Boolean)
              .join(' ')}
            title={`${commentCount} bình luận`}
          >
            <span className={styles.answerNum}>{commentCount}</span>
            <span className={styles.answerLabel}>bình luận</span>
          </div>
        </div>
      )}

      {/* Main content */}
      <div className={styles.content}>

        {/* Type + status badges */}
        <div className={styles.headerRow}>
          <StatusBadge status={status} />
          {discussion.moderationStatus === 'hidden' && <span className={styles.visibility}>Đã ẩn</span>}
          {discussion.moderationStatus === 'held' && <span className={styles.visibility}>Chờ duyệt</span>}
        </div>

        {/* Title */}
        <h2 className={[styles.title, isFeatured ? styles.titleFeatured : ''].filter(Boolean).join(' ')}>
          <Link href={ROUTES.POST(id)} className={styles.titleLink}>
            {title}
          </Link>
        </h2>

        {/* Content preview */}
        {!isCompact && content && (
          <p className={styles.preview}>
            {stripMarkdown(content.slice(0, 400))}
          </p>
        )}

        {/* Tags */}
        {tags.length > 0 && (
          <div className={styles.tags} aria-label="Tag">
            {tags.slice(0, 4).map((tag) => (
              <TopicChip key={tag.id} tag={tag} size="sm" />
            ))}
          </div>
        )}

        {/* Meta: author · time · views */}
        <div className={styles.meta}>
          {!isAnonymous && author ? (
            <div className={styles.author}>
              <Avatar src={author.avatarUrl} alt={author.fullName} size="xs" />
              <span className={styles.authorName}>
                {author.fullName}
              </span>
              <FacultyBadge role={author.role} size="sm" />
            </div>
          ) : (
            <span className={styles.anonymous}>Ẩn danh</span>
          )}

          <span className={styles.metaDot} aria-hidden="true">·</span>
          <time className={styles.time} dateTime={createdAt} title={new Date(createdAt).toLocaleString()}>
            {formatRelativeTime(createdAt)}
          </time>

          {!isCompact && (
            <>
              <span className={styles.metaDot} aria-hidden="true">·</span>
              <span className={styles.views} title={`${viewCount.toLocaleString('vi-VN')} lượt xem`}>
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M1 6s2-4 5-4 5 4 5 4-2 4-5 4-5-4-5-4z" stroke="currentColor" strokeWidth="1.2"/>
                  <circle cx="6" cy="6" r="1.5" fill="currentColor"/>
                </svg>
                {viewCount >= 1000 ? `${(viewCount / 1000).toFixed(1)}k` : viewCount}
              </span>
              <span className={styles.metaDot} aria-hidden="true">·</span>
              <span className={styles.replyCount} title={`${commentCount} bình luận`}>
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M1 2h10a.5.5 0 01.5.5v6a.5.5 0 01-.5.5H3.5L1 10V2.5A.5.5 0 011 2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
                </svg>
                {commentCount}
              </span>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
