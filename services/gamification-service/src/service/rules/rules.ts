export interface Rules {
  upvotePoints: number;
  /** Chỉ còn trong các bộ quy tắc cũ; dùng khi tính lại sự kiện "câu trả lời được chấp nhận" trước đây. */
  acceptedPoints?: number;
  /** Điểm khi bình luận được tác giả bài viết đánh dấu hữu ích. */
  helpfulAuthorPoints: number;
  /** Điểm khi bình luận được giảng viên đánh dấu hữu ích. */
  helpfulTeacherPoints: number;
  publicationPoints: number;
  upvoteDailyCap: number;
  publicationDailyCap: number;
  pairDailyCap: number;
  capEnabled: boolean;
  thresholds: number[];
}

export interface RuleUpdate extends Rules {
  expectedVersion: number;
  reason: string;
}
