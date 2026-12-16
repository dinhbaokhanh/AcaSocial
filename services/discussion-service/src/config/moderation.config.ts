import { ConfigType, registerAs } from '@nestjs/config';

function int(name: string, fallback: number, min = 1): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min)
    throw new Error(`${name} must be an integer >= ${min}`);
  return value;
}

/**
 * Tham số vận hành của quy trình kiểm duyệt. Mọi giá trị có mặc định hợp lý và có thể
 * ghi đè bằng biến môi trường, thay vì viết cứng trong service hoặc câu SQL.
 */
export const moderationConfig = registerAs('moderation', () => ({
  /** Phiên bản chính sách/prompt gửi kèm khi phân tích và ghi vào ai_inference_runs.policy_version. */
  policyVersion: process.env.MODERATION_POLICY_VERSION?.trim() || 'v1',
  /** Chu kỳ worker quét hàng đợi AIModerationJob (ms). */
  workerIntervalMs: int('AI_JOB_POLL_INTERVAL_MS', 3000, 100),
  /** Số lần xử lý tối đa trước khi tác vụ chuyển sang failed. */
  maxAttempts: int('AI_JOB_MAX_ATTEMPTS', 3),
  /** Thời gian một tiến trình giữ tác vụ (giây). */
  leaseSeconds: int('AI_JOB_LEASE_SECONDS', 90),
  /** Thời gian chờ trước lần thử lại khi AI lỗi (giây). */
  retryDelaySeconds: int('AI_JOB_RETRY_DELAY_SECONDS', 30),
  /** Timeout gọi ai-service (ms). */
  aiTimeoutMs: int('AI_MODERATION_TIMEOUT_MS', 45_000, 1000),
  /** Độ dài nội dung tối đa gửi sang mô hình kiểm duyệt của dự án. */
  moderationMaxContentChars: int('STEP7_MAX_CHARS', 20_000),
  localModerationEnabled: process.env.STEP7_ENABLED?.trim().toLowerCase() === 'true',
  externalModerationUrl: process.env.STEP7_MODERATION_URL?.trim() || '',
  aiServiceUrl: process.env.AI_SERVICE_URL?.trim() || 'http://localhost:8087',
  /** Số báo cáo tối đa một người dùng gửi trong một giờ. */
  reportsPerHour: int('REPORTS_PER_HOUR', 30),
  /** Kích thước trang của hàng đợi kiểm duyệt và danh sách hồ sơ. */
  pageSize: int('MODERATION_PAGE_SIZE', 30),
}));

export type ModerationConfig = ConfigType<typeof moderationConfig>;
