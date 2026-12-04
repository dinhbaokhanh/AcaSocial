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
import { Role } from '../../domain/user.constants';
import { valuesOf } from '../../domain/enum.util';

export class AdminUserListDto {
  @Type(() => Number) @IsInt() @Min(1) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsIn(valuesOf(Role)) role?: Role;
  @IsOptional() @IsIn(['newest', 'oldest', 'name']) sort: 'newest' | 'oldest' | 'name' = 'newest';
}

export class ChangeUserRoleDto {
  @IsIn(valuesOf(Role)) role: Role;
  @IsString() @Length(5, 500) reason: string;
}
