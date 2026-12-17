import { RefreshToken } from '../users/refresh-token.entity';
import { User } from '../users/user.entity';
import { UserRoleAudit } from '../users/role-audit.entity';
import { IdentityErd1792500000000 } from './migrations/1792500000000-identity-erd.migration';
import { IdentityErdLengths1792600000000 } from './migrations/1792600000000-identity-erd-lengths.migration';
import { DropUserPrivacy1792700000000 } from './migrations/1792700000000-drop-user-privacy.migration';

/** Danh sách entity và migration duy nhất, dùng cho ứng dụng và công cụ kiểm tra lược đồ. */
export const ENTITIES = [User, RefreshToken, UserRoleAudit];
export const MIGRATIONS = [
  IdentityErd1792500000000,
  IdentityErdLengths1792600000000,
  DropUserPrivacy1792700000000,
];
