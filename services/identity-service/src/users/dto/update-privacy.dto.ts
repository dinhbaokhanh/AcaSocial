import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { Privacy } from '../../domain/user.constants';
import { valuesOf } from '../../domain/enum.util';

export class UpdatePrivacyDto {
  @ApiProperty({
    enum: valuesOf(Privacy),
    example: Privacy.PUBLIC,
    description: '"public" hoặc "private"',
  })
  @IsIn(valuesOf(Privacy))
  privacy: Privacy;
}
