import type { EntityManager } from 'typeorm';

export async function enqueueDiscussionAnalysis(
  manager: EntityManager,
  post: { id: string; contentVersion: number; title: string; content: string },
): Promise<{ id: string }> {
  const [item] = await manager.query(
    `INSERT INTO moderation_cases (entity_type, entity_id, content_version, report_count)
     VALUES ('discussion', $1, $2, 0) RETURNING id`,
    [post.id, post.contentVersion],
  );
  await manager.query(
    `INSERT INTO ai_moderation_jobs (case_id, content_version, title, content)
     VALUES ($1, $2, $3, $4)`,
    [item.id, post.contentVersion, post.title, post.content],
  );
  return item;
}
