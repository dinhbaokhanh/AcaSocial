import {
  Body,
  Controller,
  Get,
  Post,
  NotFoundException,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Role, User } from './user.entity';
import { DisplayUsersDto } from './dto/display-users.dto';
import { ResolveUsernamesDto } from './dto/resolve-usernames.dto';

// Protected by the global InternalTokenGuard; deliberately not routed by Gateway.
@Controller('internal/users')
export class InternalUsersController {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  @Post('display')
  displayMany(@Body() dto: DisplayUsersDto) {
    if (!dto.ids.length) return [];
    return this.users.find({
      where: { id: In(dto.ids) },
      select: {
        id: true,
        username: true,
        fullName: true,
        avatarUrl: true,
        role: true,
      },
    });
  }

  @Post('resolve-usernames')
  resolveUsernames(@Body() dto: ResolveUsernamesDto) {
    if (!dto.usernames.length) return [];
    return this.users.find({
      where: { username: In(dto.usernames) },
      select: { id: true, username: true },
    });
  }

  @Get('report-recipients')
  async reportRecipients() {
    const admins = await this.users.find({
      where: { role: Role.ADMIN, isVerified: true },
      select: { id: true },
    });
    return { ids: admins.map(({ id }) => id) };
  }

  @Get(':id/display')
  async display(@Param('id', ParseUUIDPipe) id: string) {
    const user = await this.users.findOne({
      where: { id },
      select: { id: true, fullName: true, username: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return { displayName: user.fullName || user.username };
  }
}
