import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lược đồ Identity theo ERD: bảng "User", "RefreshToken", "UserRoleAudit"
 * (tên bảng PascalCase, cột snake_case, ràng buộc đặt tên tường minh, thời gian timestamptz,
 * role/privacy là varchar).
 *
 * Trước đây lược đồ do TypeORM synchronize tạo (bảng users, refresh_tokens, user_role_audits,
 * kiểu ENUM users_role_enum/users_privacy_enum). Nếu các bảng cũ tồn tại, dữ liệu được chép
 * sang bảng mới rồi bảng cũ bị xóa; trên DB trống migration chỉ tạo bảng.
 *
 * Migration là ảnh chụp cố định: chỉ dùng giá trị literal, không import hằng số của ứng dụng.
 */
export class IdentityErd1792500000000 implements MigrationInterface {
  name = 'IdentityErd1792500000000';

  async up(q: QueryRunner): Promise<void> {
    if (await q.hasTable('User')) return;
    await q.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');

    await q.query(`CREATE TABLE "User" (
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      username varchar(100),
      full_name varchar(100) NOT NULL,
      date_of_birth date,
      email varchar(255) NOT NULL,
      password_hash varchar(255) NOT NULL,
      avatar_url varchar(255),
      privacy varchar(25) NOT NULL DEFAULT 'public',
      is_verified boolean NOT NULL DEFAULT false,
      role varchar(25) NOT NULL DEFAULT 'student',
      password_changed_at timestamptz,
      last_login_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      deleted_at timestamptz,
      CONSTRAINT "PK_User" PRIMARY KEY (id),
      CONSTRAINT "UQ_User_username" UNIQUE (username),
      CONSTRAINT "UQ_User_email" UNIQUE (email))`);
    await q.query(`CREATE TABLE "RefreshToken" (
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      token_hash varchar(255) NOT NULL,
      expires_at timestamptz NOT NULL,
      revoked boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      user_id uuid NOT NULL,
      CONSTRAINT "PK_RefreshToken" PRIMARY KEY (id),
      CONSTRAINT "UQ_RefreshToken_token_hash" UNIQUE (token_hash))`);
    await q.query(`CREATE TABLE "UserRoleAudit" (
      id uuid NOT NULL DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      old_role varchar(20) NOT NULL,
      new_role varchar(20) NOT NULL,
      changed_by uuid NOT NULL,
      reason text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT "PK_UserRoleAudit" PRIMARY KEY (id))`);

    await this.copy(q, 'users', 'User', {
      id: 'id',
      username: 'username',
      full_name: 'full_name',
      date_of_birth: 'date_of_birth',
      email: 'email',
      password_hash: 'password_hash',
      // URL dài hơn 255 ký tự không còn hợp lệ theo ERD: bỏ ảnh đại diện thay vì cắt hỏng đường dẫn.
      avatar_url: 'CASE WHEN length(avatar_url) <= 255 THEN avatar_url END',
      privacy: 'privacy::text',
      is_verified: 'is_verified',
      role: 'role::text',
      password_changed_at: 'password_changed_at',
      last_login_at: 'last_login_at',
      created_at: 'created_at',
      updated_at: 'updated_at',
      deleted_at: 'deleted_at',
    });
    await this.copy(
      q,
      'refresh_tokens',
      'RefreshToken',
      {
        id: 'id',
        token_hash: 'token_hash',
        expires_at: 'expires_at',
        revoked: 'revoked',
        created_at: 'created_at',
        user_id: 'user_id',
      },
      'user_id IN (SELECT id FROM "User")',
    );
    await this.copy(q, 'user_role_audits', 'UserRoleAudit', {
      id: 'id',
      user_id: 'user_id',
      old_role: 'old_role',
      new_role: 'new_role',
      changed_by: 'changed_by',
      reason: 'reason',
      created_at: 'created_at',
    });

    await q.query(`ALTER TABLE "RefreshToken" ADD CONSTRAINT "FK_RefreshToken_user_id"
      FOREIGN KEY (user_id) REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE NO ACTION`);
    await q.query(
      'CREATE INDEX "IDX_RefreshToken_user_id" ON "RefreshToken" (user_id)',
    );
    await q.query(
      'CREATE INDEX "IDX_UserRoleAudit_user_id_created_at" ON "UserRoleAudit" (user_id, created_at)',
    );

    await q.query('DROP TABLE IF EXISTS refresh_tokens');
    await q.query('DROP TABLE IF EXISTS user_role_audits');
    await q.query('DROP TABLE IF EXISTS users');
    await q.query('DROP TYPE IF EXISTS users_role_enum');
    await q.query('DROP TYPE IF EXISTS users_privacy_enum');
  }

  /** Chép các cột có ở cả bảng cũ và bảng mới (bảng cũ do synchronize tạo, có thể thiếu cột ở bản cũ hơn). */
  private async copy(
    q: QueryRunner,
    from: string,
    to: string,
    columns: Record<string, string>,
    where = 'true',
  ) {
    if (!(await q.hasTable(from))) return;
    const rows: { column_name: string }[] = await q.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1`,
      [from],
    );
    const legacy = new Set(rows.map((r) => r.column_name));
    const pairs = Object.entries(columns).filter(([target]) =>
      legacy.has(target),
    );
    await q.query(
      `INSERT INTO "${to}" (${pairs.map(([t]) => t).join(', ')})
       SELECT ${pairs.map(([, expr]) => expr).join(', ')} FROM ${from} WHERE ${where}`,
    );
  }

  async down(): Promise<void> {
    throw new Error(
      'IdentityErd1792500000000 cannot be reverted; restore from backup instead',
    );
  }
}
