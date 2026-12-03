require('ts-node/register/transpile-only');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const policy = require('../src/common/content-policy');
const { CasesService } = require('../src/moderation/cases.service');
const { ModerationCase } = require('../src/moderation/entities/moderation-case.entity');
const { AIModerationJob } = require('../src/moderation/entities/ai-moderation-job.entity');
const { ContentReport } = require('../src/moderation/entities/content-report.entity');

const post = { id: 'post', contentVersion: 1, title: 'title', content: 'body', visibility: true, moderationStatus: 'approved', pendingRevision: false };
policy.lockPost = async () => post;
const dto = { entityId: 'post', contentVersion: 1, reasonCode: 'spam', details: 'ads' };
const user = { id: 'user', role: 'student' };
const moderator = { id: 'mod', role: 'moderator' };
const config = { policyVersion: 'v1', reportsPerHour: 30, pageSize: 30, workerIntervalMs: 1000, maxAttempts: 3, leaseSeconds: 90, retryDelaySeconds: 30 };

/** EntityManager giả: ghi lại thao tác, cho phép ghi đè từng phương thức. */
function manager(overrides = {}) {
  const calls = [];
  const record = (name, result) => async (...args) => { calls.push([name, ...args]); return typeof result === 'function' ? result(...args) : result; };
  const m = {
    calls,
    existsBy: record('existsBy', false),
    countBy: record('countBy', 0),
    findOne: record('findOne', null),
    insert: record('insert', {}),
    increment: record('increment', {}),
    create: (_entity, value) => value,
    save: record('save', (_entity, value) => ({ id: 'case', ...value })),
    update: record('update', { affected: 1 }),
    query: record('query', []),
    ...overrides,
  };
  return m;
}
function service(m) {
  const db = { manager: m, transaction: (fn) => fn(m) };
  const outbox = { event: async () => m.calls.push(['outbox']) };
  return new CasesService(db, { get: (_key, fallback) => fallback }, outbox, config);
}

test('report requires authentication', async () => {
  await assert.rejects(() => service(manager()).report({}, dto), /Authentication/);
});

test('report rejects stale version', async () => {
  await assert.rejects(() => service(manager()).report(user, { ...dto, contentVersion: 2 }), /Content changed/);
});

test('duplicate report does not enqueue or increment', async () => {
  const m = manager({ existsBy: async () => true });
  assert.deepEqual(await service(m).report(user, dto), { accepted: true });
  assert.equal(m.calls.length, 0);
});

test('report limit comes from config', async () => {
  const m = manager({ countBy: async () => config.reportsPerHour });
  await assert.rejects(() => service(m).report(user, dto), /Report limit/);
});

test('new report opens case, queues AI job and stores reason in details', async () => {
  const m = manager();
  await service(m).report(user, dto);
  const inserts = m.calls.filter(([name]) => name === 'insert');
  const job = inserts.find(([, entity]) => entity === AIModerationJob)?.[2];
  assert.equal(job.caseId, 'case');
  assert.equal(job.moderationCaseId, 'case');
  const report = inserts.find(([, entity]) => entity === ContentReport)?.[2];
  assert.equal(report.details, '[spam] ads');
  assert.equal(report.moderationCaseId, 'case');
  assert.ok(m.calls.some(([name, entity, , column]) => name === 'increment' && entity === ModerationCase && column === 'reportCount'));
  assert.ok(m.calls.some(([name]) => name === 'outbox'));
});

test('report reuses the open case of the same version', async () => {
  const m = manager({ findOne: async () => ({ id: 'existing' }) });
  await service(m).report(user, dto);
  assert.ok(!m.calls.some(([name, entity]) => name === 'insert' && entity === AIModerationJob));
  assert.equal(m.calls.find(([name, entity]) => name === 'insert' && entity === ContentReport)[2].moderationCaseId, 'existing');
});

test('ordinary user cannot read moderation cases', async () => {
  await assert.rejects(() => service(manager()).list(user, { status: 'open', page: 1 }), /Moderator or admin|staff/i);
});

test('concurrent claim loser is rejected', async () => {
  const qb = { innerJoin: () => qb, where: () => qb, andWhere: () => qb, setLock: () => qb, getOne: async () => null };
  const m = manager({ createQueryBuilder: () => qb });
  await assert.rejects(() => service(m).claim(moderator, 'case'), /Case unavailable/);
});
