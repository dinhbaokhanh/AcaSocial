import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Đồng bộ độ dài và ràng buộc NULL với ERD Identity:
 * User.username, User.full_name: varchar(255);
 * UserRoleAudit.old_role, new_role: varchar(25), cho phép NULL; UserRoleAudit.reason cho phép NULL.
 *
 * Migration là ảnh chụp cố định: chỉ dùng giá trị literal, không import hằng số của ứng dụng.
 */
export class IdentityErdLengths1792600000000 implements MigrationInterface {
  name = 'IdentityErdLengths1792600000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "User"
      ALTER COLUMN username TYPE varchar(255),
      ALTER COLUMN full_name TYPE varchar(255)`);
    await q.query(`ALTER TABLE "UserRoleAudit"
      ALTER COLUMN old_role TYPE varchar(25),
      ALTER COLUMN old_role DROP NOT NULL,
      ALTER COLUMN new_role TYPE varchar(25),
      ALTER COLUMN new_role DROP NOT NULL,
      ALTER COLUMN reason DROP NOT NULL`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE "UserRoleAudit" SET reason = '' WHERE reason IS NULL`);
    await q.query(`ALTER TABLE "UserRoleAudit"
      ALTER COLUMN reason SET NOT NULL,
      ALTER COLUMN new_role SET NOT NULL,
      ALTER COLUMN new_role TYPE varchar(20),
      ALTER COLUMN old_role SET NOT NULL,
      ALTER COLUMN old_role TYPE varchar(20)`);
    await q.query(`ALTER TABLE "User"
      ALTER COLUMN full_name TYPE varchar(100),
      ALTER COLUMN username TYPE varchar(100)`);
  }
}
