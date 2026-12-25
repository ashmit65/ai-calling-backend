import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { KnowledgeService } from './knowledge.service';
import { KnowledgeController } from './knowledge.controller';
import { ClientController } from './client.controller';
import { AuthModule } from '../auth/auth.module';

@Module({ imports: [PrismaModule, AuthModule], controllers: [KnowledgeController, ClientController], providers: [KnowledgeService], exports: [KnowledgeService] })
export class KnowledgeModule {}
