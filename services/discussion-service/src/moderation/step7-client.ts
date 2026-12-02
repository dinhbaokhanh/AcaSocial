import { setTimeout as delay } from 'node:timers/promises';

const labels = ['CLEAN', 'OFFENSIVE', 'HATE', 'SPAM'] as const;
const routes = ['low_risk', 'review', 'review_high'] as const;

export interface Step7Result {
  label: (typeof labels)[number];
  moderation_label?: Step7Result['label'] | null;
  label_source?: 'direct_insult_rule' | 'repetition_rule' | null;
  model_label?: Step7Result['label'] | null;
  route: (typeof routes)[number];
  violation_score: number;
  scores: Record<Step7Result['label'], number>;
  inference_ms: number;
}

interface Step7Job {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  result?: Step7Result;
}

function isProbability(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 1;
}

export async function analyzeWithStep7(
  baseUrl: string,
  title: string,
  content: string,
  policyVersion: string,
) {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/api/v1/moderate`;
  const signal = AbortSignal.timeout(35_000);

  async function request(url: string, options?: RequestInit): Promise<Step7Job> {
    const response = await fetch(url, { ...options, signal });
    if (!response.ok) throw new Error('STEP7_UNAVAILABLE');
    const job = (await response.json()) as Step7Job | null;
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

  const step7 = job.result;
  if (
    !step7 ||
    !labels.includes(step7.label) ||
    !routes.includes(step7.route) ||
    !isProbability(step7.violation_score) ||
    !labels.every((label) => isProbability(step7.scores?.[label])) ||
    !Number.isFinite(step7.inference_ms) ||
    step7.inference_ms < 0
  ) {
    throw new Error('STEP7_INVALID_RESULT');
  }

  const expectedModerationLabel = step7.label === 'CLEAN' && step7.route !== 'low_risk'
    ? null
    : step7.label;
  if (step7.moderation_label !== undefined && step7.moderation_label !== expectedModerationLabel)
    throw new Error('STEP7_INVALID_RESULT');

  const needsReview = step7.route !== 'low_risk';
  return {
    status: needsReview ? 'uncertain' : 'completed',
    recommendedAction: needsReview ? 'review' : 'allow',
    categories: [],
    modelVersion: 'step7-llama-sft',
    promptVersion: policyVersion,
    step7,
  };
}
