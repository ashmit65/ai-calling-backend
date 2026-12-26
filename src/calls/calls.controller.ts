import { Body, Controller, Delete, Get, Post, Req, UseGuards } from '@nestjs/common';
import { CallsService } from './calls.service';
import { ConversationOrchestrator } from '../orchestrator/orchestrator.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('calls')
@UseGuards(JwtAuthGuard)
export class CallsController {
  constructor(
    private readonly callsService: CallsService,
    private readonly orchestrator: ConversationOrchestrator,
  ) {}

  @Get()
  findAll(@Req() request: any) {
    if (!request.user.clientId || !request.user.id) return [];
    return this.callsService.findAllCalls(request.user.clientId, request.user.id);
  }

  @Post()
  async create(@Req() request: any, @Body() body: any) {
    const result = await this.orchestrator.process({
      phone: body.phone,
      transcript: body.transcript,
      clientId: request.user.clientId,
      userId: request.user.id,
    });
    return {
      call: result.metadata?.callRecord,
      intent: result.metadata?.intent,
      branch: result.handler.toUpperCase(),
      response: result.metadata?.branchResponse,
    };
  }

  @Delete()
  deleteHistory(@Req() request: any) {
    if (!request.user.clientId || !request.user.id) return { count: 0 };
    return this.callsService.deleteHistory(request.user.clientId, request.user.id);
  }
}
