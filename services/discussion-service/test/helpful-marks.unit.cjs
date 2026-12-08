require('ts-node/register/transpile-only');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const policy = require('../src/common/content-policy');
const { CommentsService } = require('../src/comments/comments.service');

const post = { id: 'post', authorId: 'author', title: 'title', status: 'open', visibility: true };
const comments = {
  A: { id: 'A', discussionId: 'post', authorId: 'alice', contentVersion: 1 },
  B: { id: 'B', discussionId: 'post', authorId: 'bob', contentVersion: 1 },
};
policy.lockCommentPost = async (_m, id) => ({ post, comment: comments[id] });

/** EntityManager giả, lưu CommentHelpfulMark trong bộ nhớ. */
function manager(marks) {
  const events = [];
  let queried = false;
  const matches = (mark, where) => Object.entries(where).every(([key, value]) =>
    value && typeof value === 'object' && 'value' in value ? value.value.includes(mark[key]) : mark[key] === value);
  const m = {
    events,
    get queried() { return queried; },
    findOne: async (_entity, { where }) => marks.find((mark) => matches(mark, where)) ?? null,
    insert: async (_entity, value) => { marks.push({ id: `m${marks.length + 1}`, revokedAt: null, ...value }); },
    update: async (_entity, where, changes) => { marks.filter((mark) => matches(mark, where)).forEach((mark) => Object.assign(mark, changes)); },
    createQueryBuilder: () => {
      queried = true;
      const qb = {
        innerJoin: () => qb, where: () => qb, andWhere: () => qb,
        getMany: async () => marks.filter((mark) => mark.markerId === 'author' && mark.markerRole === 'author' && !mark.revokedAt),
      };
      return qb;
    },
  };
  return m;
}

function service(m) {
  const db = { manager: m, transaction: (fn) => fn(m) };
  const outbox = { event: async (_m, type, data) => m.events.push({ type, ...data }) };
  const svc = new CommentsService(db, outbox, {}, {}, {});
  svc.presentOne = async () => null;
  return svc;
}

const active = (marks, commentId, markerId) =>
  marks.some((mark) => mark.commentId === commentId && mark.markerId === markerId && !mark.revokedAt);

test('author marking a second comment moves the mark', async () => {
  const marks = [{ id: 'm0', commentId: 'A', markerId: 'author', markerRole: 'author', commentVersion: 1, revokedAt: null }];
  const m = manager(marks);
  await service(m).markHelpful('B', { id: 'author', role: 'student' });
  assert.equal(active(marks, 'A', 'author'), false);
  assert.equal(active(marks, 'B', 'author'), true);
  assert.deepEqual(m.events.map((e) => [e.type, e.recipientId]), [['comment.marked_helpful', 'bob']]);
});

test('teacher marks are not limited per post', async () => {
  const marks = [{ id: 'm0', commentId: 'A', markerId: 'teacher', markerRole: 'teacher', commentVersion: 1, revokedAt: null }];
  const m = manager(marks);
  await service(m).markHelpful('B', { id: 'teacher', role: 'teacher' });
  assert.equal(active(marks, 'A', 'teacher'), true);
  assert.equal(active(marks, 'B', 'teacher'), true);
  assert.equal(m.queried, false);
});
