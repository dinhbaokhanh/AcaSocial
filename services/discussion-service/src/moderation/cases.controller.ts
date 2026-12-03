import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { GatewayAuthGuard } from '../common/guards/gateway-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { GatewayUser } from '../common/decorators/current-user.decorator';
import { CaseListQueryDto, ReportDto } from './moderation.dto';
import { CasesService } from './cases.service';

@Controller()
@UseGuards(GatewayAuthGuard)
export class CasesController {
  constructor(private readonly cases: CasesService) {}

  @Post('content-reports')
  report(@CurrentUser() user: GatewayUser, @Body() dto: ReportDto) {
    return this.cases.report(user, dto);
  }

  @Get('moderation/cases')
  list(@CurrentUser() user: GatewayUser, @Query() query: CaseListQueryDto) {
    return this.cases.list(user, query);
  }

  @Post('moderation/cases/:id/claim')
  claim(@CurrentUser() user: GatewayUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.cases.claim(user, id);
  }
}
