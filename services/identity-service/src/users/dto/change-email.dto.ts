import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, Length, MaxLength } from 'class-validator';
import { USER_LIMITS } from '../../domain/user.constants';

export class RequestChangeEmailDto {
  @ApiProperty({
    example: 'newemail@example.com',
    description: 'Email mới muốn chuyển sang',
  })
  @IsEmail()
  @MaxLength(USER_LIMITS.EMAIL_MAX)
  newEmail: string;
}

export class ConfirmChangeEmailDto {
  @ApiProperty({ example: 'newemail@example.com' })
  @IsEmail()
  @MaxLength(USER_LIMITS.EMAIL_MAX)
  newEmail: string;

  @ApiProperty({
    example: '371924',
    description: 'Mã OTP 6 chữ số gửi đến email mới',
  })
  @IsNotEmpty()
  @Length(6, 6)
  otp: string;
}
