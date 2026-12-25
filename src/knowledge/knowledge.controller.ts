import { Body, Controller, Delete, Get, InternalServerErrorException, Logger, Param, Post, Req, UseGuards } from '@nestjs/common';
import { KnowledgeService } from './knowledge.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('clients/:clientId/knowledge')
@UseGuards(JwtAuthGuard)
export class KnowledgeController {
  private readonly logger = new Logger(KnowledgeController.name);
  constructor(private readonly knowledge: KnowledgeService) {}

  @Get()
  list(@Param('clientId') requestedClientId: string, @Req() request: any) {
    this.assertClient(requestedClientId, request.user.clientId);
    return this.knowledge.list(request.user.clientId);
  }

  @Delete(':documentId')
  remove(@Param('clientId') requestedClientId: string, @Param('documentId') documentId: string, @Req() request: any) {
    this.assertClient(requestedClientId, request.user.clientId);
    return this.knowledge.remove(request.user.clientId, documentId);
  }

  @Post('reindex')
  reindex(@Param('clientId') requestedClientId: string, @Req() request: any) {
    this.assertClient(requestedClientId, request.user.clientId);
    return this.knowledge.reindex(request.user.clientId);
  }

  @Post()
  create(@Param('clientId') requestedClientId: string, @Req() request: any, @Body() body: { title: string; content: string }) {
    const clientId = request.user.clientId;
    this.assertClient(requestedClientId, clientId);
    return this.knowledge.ingest(clientId, body.title, body.content).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Knowledge upload failed: ${message}`, error instanceof Error ? error.stack : undefined);
      if (process.env.NODE_ENV !== 'production') throw new InternalServerErrorException(message);
      throw new InternalServerErrorException('Knowledge upload failed');
    });
  }

  private assertClient(requestedClientId: string, actualClientId?: string) {
    if (!actualClientId || actualClientId !== requestedClientId) throw new Error('Client access denied');
  }
}
