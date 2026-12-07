import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Role, USER_LIMITS } from '../domain/user.constants';

/**
 * ERD Identity 3 — UserRoleAudit: nhật ký đổi vai trò.
 * user_id và changed_by là tham chiếu logic, không đặt khóa ngoại, để nhật ký còn nguyên
 * khi tài khoản liên quan bị xóa.
 */
@Entity('UserRoleAudit')
@Index('IDX_UserRoleAudit_user_id_created_at', ['userId', 'createdAt'])
export class UserRoleAudit {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_UserRoleAudit',
  })
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({
    name: 'old_role',
    type: 'varchar',
    length: USER_LIMITS.AUDIT_ROLE_MAX,
    nullable: true,
  })
  oldRole: Role | null;

  @Column({
    name: 'new_role',
    type: 'varchar',
    length: USER_LIMITS.AUDIT_ROLE_MAX,
    nullable: true,
  })
  newRole: Role | null;

  @Column({ name: 'changed_by', type: 'uuid' })
  changedBy: string;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
