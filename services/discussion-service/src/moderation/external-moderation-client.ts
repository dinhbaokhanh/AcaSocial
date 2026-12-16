import { setTimeout as delay } from 'node:timers/promises';

const labels = ['CLEAN', 'OFFENSIVE', 'HATE', 'SPAM'] as const;
const routes = ['low_risk', 'review', 'review_high'] as const;
const reviewSignals = ['direct_threat', 'private_contact'] as const;

export interface ModerationModelResult {
  label: (typeof labels)[number];
  moderation_label?: ModerationModelResult['label'] | null;
  label_source?: 'direct_insult_rule' | 'repetition_rule' | null;
  model_label?: ModerationModelResult['label'] | null;
  review_signals?: (typeof reviewSignals)[number][];
  route: (typeof routes)[number];
  violation_score: number;
  scores: Record<ModerationModelResult['label'], number>;
  classifier_sha256?: string | null;
  inference_ms: number;
}

interface ExternalModerationJob {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  result?: ModerationModelResult;
}

function isProbability(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 1;
}

/** Gửi và chờ tác vụ theo giao thức /api/v1/moderate của mô hình chạy riêng. */
export async function requestExternalModerationAnalysis(
  baseUrl: string,
  title: string,
  content: string,
  policyVersion: string,
) {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/api/v1/moderate`;
  const signal = AbortSignal.timeout(35_000);

  async function request(url: string, options?: RequestInit): Promise<ExternalModerationJob> {
    const response = await fetch(url, { ...options, signal });
    if (!response.ok) throw new Error('STEP7_UNAVAILABLE');
    const job = (await response.json()) as ExternalModerationJob | null;
    if (!job || typeof job.id !== 'string' || !/^[a-f0-9]{32}$/.test(job.id))
      throw new Error('STEP7_INVALID_JOB');
    return job;
  }

  const submitted = await request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `${title}\n${content}` }),
  });
  if (submitted.status !== 'queued') throw new Error('STEP7_INVALID_SUBMISSION');

  const jobUrl = `${endpoint}/${submitted.id}`;
  let job = await request(jobUrl);
  while (
    job.id === submitted.id &&
    (job.status === 'queued' || job.status === 'running')
  ) {
    await delay(200, undefined, { signal });
    job = await request(jobUrl);
  }
  if (job.id !== submitted.id || job.status !== 'done')
    throw new Error('STEP7_JOB_FAILED');

  const modelResult = job.result;
  if (
    !modelResult ||
    !labels.includes(modelResult.label) ||
    !routes.includes(modelResult.route) ||
    !isProbability(modelResult.violation_score) ||
    !labels.every((label) => isProbability(modelResult.scores?.[label])) ||
    !Number.isFinite(modelResult.inference_ms) ||
    modelResult.inference_ms < 0
  ) {
    throw new Error('STEP7_INVALID_RESULT');
  }

  const expectedModerationLabel = modelResult.label === 'CLEAN' && modelResult.route !== 'low_risk'
    ? null
    : modelResult.label;
  const needsReview = modelResult.route !== 'low_risk';
  const moderationLabel = modelResult.moderation_label;
  if (
    moderationLabel !== undefined &&
    moderationLabel !== expectedModerationLabel &&
    !(needsReview && moderationLabel === null)
  ) throw new Error('STEP7_INVALID_RESULT');
  const signals = modelResult.review_signals;
  if (
    signals !== undefined &&
    (!Array.isArray(signals) ||
      signals.some((signal) => !reviewSignals.includes(signal)) ||
      (signals.length > 0 && !needsReview))
  ) throw new Error('STEP7_INVALID_RESULT');

  return {
    status: needsReview ? 'uncertain' : 'completed',
    recommendedAction: needsReview ? 'review' : 'allow',
    categories: [],
    modelVersion: modelResult.classifier_sha256 ? 'step7-llama-sft+linear' : 'step7-llama-sft',
    promptVersion: policyVersion,
    step7: modelResult,
  };
}
