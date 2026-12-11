import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import {
  ASSIGNABLE_ROLES,
  AssignableRoles,
  Role,
} from '../../domain/user.constants';
import { valuesOf } from '../../domain/enum.util';

export class AdminUserListDto {
  @Type(() => Number) @IsInt() @Min(1) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsIn(valuesOf(Role)) role?: Role;
  @IsOptional() @IsIn(['newest', 'oldest', 'name']) sort:
    | 'newest'
    | 'oldest'
    | 'name' = 'newest';
}

export class ChangeUserRoleDto {
  @IsIn(ASSIGNABLE_ROLES) role: AssignableRoles;
  @IsString() @Length(5, 500) reason: string;
}
