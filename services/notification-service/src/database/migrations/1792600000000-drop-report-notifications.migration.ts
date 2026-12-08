import { MigrationInterface, QueryRunner } from 'typeorm'

/** Xóa thông báo content.reported cũ; báo cáo vi phạm không còn tạo thông báo. */
export class DropReportNotifications1792600000000 implements MigrationInterface {
  name = 'DropReportNotifications1792600000000'

  async up(q: QueryRunner): Promise<void> {
    if (await q.hasTable('notifications'))
      await q.query(`DELETE FROM notifications WHERE type = 'content.reported'`)
  }

  async down(): Promise<void> {
  }
}
