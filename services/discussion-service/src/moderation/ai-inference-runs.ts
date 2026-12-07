import { EntityManager } from 'typeorm';
import { AIModerationJob } from './entities/ai-moderation-job.entity';
import { ContentKind } from '../domain/discussion.constants';

/**
 * Bảng hạ tầng ai_inference_runs (ngoài ERD, được giữ lại): lưu kết quả đầy đủ của mô hình AI
 * vì AIModerationJob.result theo ERD chỉ là varchar(255). id của bản ghi trùng id tác vụ.
 * Mọi câu SQL tới bảng này nằm tại đây.
 */
const TABLE = 'ai_inference_runs';

export interface AiAnalysisResult {
  status: string;
  recommendedAction: string;
  categories: unknown[];
  modelVersion?: string;
  step7?: unknown;
  [key: string]: unknown;
}

export async function recordInferenceRun(
  m: EntityManager, job: AIModerationJob, entityId: string, result: AiAnalysisResult, policyVersion: string,
) {
  await m.query(
    `INSERT INTO ${TABLE} (id, inference_id, entity_type, entity_id, content_version, model_version, policy_version,
       recommended_action, raw_result)
     VALUES ($1, $1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (inference_id) DO NOTHING`,
    [job.id, ContentKind.DISCUSSION, entityId, job.contentVersion, result.modelVersion ?? 'unknown',
      policyVersion, result.recommendedAction, JSON.stringify(result)],
  );
}

export async function inferenceResults(m: EntityManager, jobIds: string[]) {
  if (!jobIds.length) return new Map<string, AiAnalysisResult>();
  const rows: { id: string; raw_result: AiAnalysisResult }[] = await m.query(
    `SELECT id, raw_result FROM ${TABLE} WHERE id = ANY($1::uuid[])`,
    [jobIds],
  );
  return new Map(rows.map((row) => [row.id, row.raw_result]));
}
