import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CallsService {
  private readonly logger = new Logger(CallsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async createCall(phone: string, clientId: string, userId: string, conversationId: string, intent?: string, transcript?: string) {
    this.logger.log(`Logging new call initialization for phone: ${phone}`);
    return this.prisma.call.create({
      data: {
        phone,
        clientId,
        userId,
        conversationId,
        intent: intent ?? null,
        transcript: transcript ?? null,
      },
    });
  }

  async updateCall(id: string, data: { intent?: string; transcript?: string; reply?: string }) {
    this.logger.log(`Updating call ${id} attributes`);
    return this.prisma.call.update({
      where: { id },
      data,
    });
  }

  async saveTranscript(id: string, transcript: string) {
    this.logger.log(`Saving transcript for call ${id}`);
    return this.prisma.call.update({
      where: { id },
      data: { transcript },
    });
  }

  async findCall(id: string) {
    this.logger.log(`Retrieving call record: ${id}`);
    return this.prisma.call.findUnique({
      where: { id },
    });
  }

  async findAllCalls(clientId: string, userId: string) {
    this.logger.log('Retrieving all call records');
    return this.prisma.call.findMany({ where: { clientId, userId }, orderBy: { createdAt: 'asc' } });
  }

  async deleteHistory(clientId: string, userId: string) {
    return this.prisma.call.deleteMany({ where: { clientId, userId } });
  }

  async recentTurns(clientId: string, userId: string, conversationId: string, limit = 6) {
    return this.prisma.call.findMany({
      where: { clientId, userId, conversationId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 6),
      select: { transcript: true, reply: true },
    }).then(rows => rows.reverse());
  }
}
