import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('clients')
@UseGuards(JwtAuthGuard)
export class ClientController {
  constructor(private readonly prisma: PrismaService) {}
  @Post()
  create(@Body() body: { name: string; supportPhone?: string; supportEmail?: string }) {
    return this.prisma.client.create({ data: body });
  }
}
