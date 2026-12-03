import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { RefreshToken } from './refresh-token.entity';
import { Privacy, Role, USER_LIMITS } from '../domain/user.constants';

// Giữ đường import cũ cho các module đang dùng.
export { Privacy, Role } from '../domain/user.constants';

/** ERD Identity 1 — User: thông tin đăng nhập, hồ sơ, vai trò và trạng thái tài khoản. */
@Entity('User')
@Unique('UQ_User_username', ['username'])
@Unique('UQ_User_email', ['email'])
export class User {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_User' })
  id: string;

  /** Chỉ được gán khi người dùng xác minh tài khoản bằng OTP. */
  @Column({ type: 'varchar', length: USER_LIMITS.USERNAME_MAX, nullable: true })
  username: string | null;

  @Column({
    name: 'full_name',
    type: 'varchar',
    length: USER_LIMITS.FULL_NAME_MAX,
  })
  fullName: string;

  @Column({ name: 'date_of_birth', type: 'date', nullable: true })
  dateOfBirth: Date | null;

  @Column({ type: 'varchar', length: USER_LIMITS.EMAIL_MAX })
  email: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255 })
  passwordHash: string;

  @Column({
    name: 'avatar_url',
    type: 'varchar',
    length: USER_LIMITS.URL_MAX,
    nullable: true,
  })
  avatarUrl: string | null;

  @Column({
    type: 'varchar',
    length: USER_LIMITS.ROLE_MAX,
    default: Privacy.PUBLIC,
  })
  privacy: Privacy;

  @Column({ name: 'is_verified', type: 'boolean', default: false })
  isVerified: boolean;

  @Column({
    type: 'varchar',
    length: USER_LIMITS.ROLE_MAX,
    default: Role.STUDENT,
  })
  role: Role;

  /**
   * Thời điểm đổi mật khẩu hoặc vai trò gần nhất. JwtStrategy từ chối access token
   * phát hành trước thời điểm này.
   */
  @Column({ name: 'password_changed_at', type: 'timestamptz', nullable: true })
  passwordChangedAt: Date | null;

  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
  lastLoginAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  /** Xóa mềm: bản ghi vẫn được giữ trong database. */
  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;

  @OneToMany(() => RefreshToken, (token) => token.user)
  refreshTokens: RefreshToken[];
}
