import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { GatewayUser } from '../common/decorators/current-user.decorator';
import { GatewayAuthGuard } from '../common/guards/gateway-auth.guard';
import {
  UpdateRoomDto,
  CreateRoomDto,
  CreateRoomRuleDto,
  UpdateRoomStatusDto,
  UpdateRoomPolicyDto,
} from './room.dto';
import { RoomType } from './room.entity';
import { RoomsService } from './rooms.service';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  list(
    @CurrentUser() user: GatewayUser,
    @Query('type') type?: RoomType,
    @Query('parentRoomId') parentRoomId?: string,
  ) {
    return this.rooms.list(type, parentRoomId, user);
  }

  @Get(':idOrSlug')
  findOne(@Param('idOrSlug') idOrSlug: string) {
    return this.rooms.findOne(idOrSlug);
  }

  @Post()
  @UseGuards(GatewayAuthGuard)
  create(@Body() dto: CreateRoomDto, @CurrentUser() user: GatewayUser) {
    return this.rooms.create(dto, user);
  }

  @Patch(':id')
  @UseGuards(GatewayAuthGuard)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoomDto, @CurrentUser() user: GatewayUser) {
    return this.rooms.update(id, dto, user);
  }

  @Post(':id/rules')
  @UseGuards(GatewayAuthGuard)
  addRule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRoomRuleDto,
    @CurrentUser() user: GatewayUser,
  ) {
    return this.rooms.addRule(id, dto, user);
  }

  @Get(':id/policy-history')
  @UseGuards(GatewayAuthGuard)
  policyHistory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: GatewayUser,
  ) {
    return this.rooms.policyHistory(id, user);
  }

  @Patch(':id/policy')
  @UseGuards(GatewayAuthGuard)
  policy(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoomPolicyDto,
    @CurrentUser() user: GatewayUser,
  ) {
    return this.rooms.updatePolicy(id, dto, user);
  }

  @Patch(':id/status')
  @UseGuards(GatewayAuthGuard)
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoomStatusDto,
    @CurrentUser() user: GatewayUser,
  ) {
    return this.rooms.updateStatus(id, dto, user);
  }
}
