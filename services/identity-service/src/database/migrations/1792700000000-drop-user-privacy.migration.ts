import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bỏ tính năng quyền riêng tư tài khoản: xóa cột User.privacy.
 *
 * Migration là ảnh chụp cố định: chỉ dùng giá trị literal, không import hằng số của ứng dụng.
 */
export class DropUserPrivacy1792700000000 implements MigrationInterface {
  name = 'DropUserPrivacy1792700000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "User" DROP COLUMN IF EXISTS privacy`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "User" ADD COLUMN privacy varchar(25) NOT NULL DEFAULT 'public'`,
    );
  }
}
