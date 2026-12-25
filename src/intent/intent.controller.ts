import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { IntentService } from './intent.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('intent')
@UseGuards(JwtAuthGuard)
export class IntentController {
  constructor(private readonly intentService: IntentService) {}

  @Post()
  async detectIntent(@Body('transcript') transcript: string) {
    const result = await this.intentService.detect(transcript);
    return result;
  }
}
