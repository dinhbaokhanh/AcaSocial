import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from './user.entity';

/**
 * ERD Identity 2 — RefreshToken: mỗi thiết bị đăng nhập một token.
 * Chỉ lưu SHA-256 của token; token gốc chỉ nằm ở client.
 */
@Entity('RefreshToken')
@Unique('UQ_RefreshToken_token_hash', ['tokenHash'])
@Index('IDX_RefreshToken_user_id', ['userId'])
export class RefreshToken {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_RefreshToken',
  })
  id: string;

  @Column({ name: 'token_hash', type: 'varchar', length: 255 })
  tokenHash: string;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  /** true khi đăng xuất, đổi mật khẩu hoặc bị đổi vai trò. */
  @Column({ type: 'boolean', default: false })
  revoked: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  /** Xóa cứng người dùng thì xóa luôn token (ON DELETE CASCADE). */
  @ManyToOne(() => User, (user) => user.refreshTokens, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'FK_RefreshToken_user_id',
  })
  user: User;
}
