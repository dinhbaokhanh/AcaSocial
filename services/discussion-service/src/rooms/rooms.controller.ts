import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { GatewayUser } from '../common/decorators/current-user.decorator';
import { GatewayAuthGuard } from '../common/guards/gateway-auth.guard';
import { CreateRoomDto, ListRoomsQueryDto, UpdateRoomConfigDto, UpdateRoomDto, UpdateRoomStatusDto } from './room.dto';
import { RoomsService } from './rooms.service';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  list(@CurrentUser() user: GatewayUser, @Query() query: ListRoomsQueryDto) {
    return this.rooms.list(query, user);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: GatewayUser) {
    return this.rooms.findOne(id, user);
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

  @Get(':id/policy-history')
  @UseGuards(GatewayAuthGuard)
  policyHistory(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: GatewayUser) {
    return this.rooms.policyHistory(id, user);
  }

  /** Cập nhật DiscussionRoomConfig (creatingPolicy, reviewPolicy). */
  @Patch(':id/config')
  @UseGuards(GatewayAuthGuard)
  updateConfig(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoomConfigDto, @CurrentUser() user: GatewayUser) {
    return this.rooms.updateConfig(id, dto, user);
  }

  @Patch(':id/status')
  @UseGuards(GatewayAuthGuard)
  updateStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoomStatusDto, @CurrentUser() user: GatewayUser) {
    return this.rooms.updateStatus(id, dto, user);
  }
}
