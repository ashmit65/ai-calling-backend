import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI, { toFile } from 'openai';
import { IsttProvider, SttResponse } from '../stt.interface';

const EXTENSIONS: Record<string, string> = {
  'audio/flac': 'flac', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3',
  'audio/mp4': 'mp4', 'audio/x-m4a': 'm4a', 'audio/ogg': 'ogg',
  'audio/wav': 'wav', 'audio/webm': 'webm', 'video/mp4': 'mp4', 'video/webm': 'webm',
};

@Injectable()
export class GroqWhisperProvider implements IsttProvider {
  private readonly client: OpenAI;

  constructor(private readonly config: ConfigService) {
    this.client = new OpenAI({
      apiKey: config.get<string>('GROQ_API_KEY'),
      baseURL: config.get<string>('GROQ_BASE_URL', 'https://api.groq.com/openai/v1'),
      timeout: 10000,
    });
  }

  async transcribe(audioBuffer: Buffer, mimeType = 'audio/webm'): Promise<SttResponse> {
    const extension = EXTENSIONS[mimeType.toLowerCase()];
    if (!extension) throw new Error('Unsupported audio format.');
    try {
      const prompt = this.config.get<string>('GROQ_STT_PROMPT')?.trim();
      const result = await this.client.audio.transcriptions.create({
        file: await toFile(audioBuffer, `recording.${extension}`, { type: mimeType }),
        model: this.config.get<string>('GROQ_STT_MODEL', 'whisper-large-v3'),
        response_format: 'json',
        language: this.config.get<string>('STT_LANGUAGE', 'en'),
        ...(prompt ? { prompt } : {}),
      });
      return { transcript: result.text || '', metadata: { provider: 'groq-whisper', model: this.config.get<string>('GROQ_STT_MODEL', 'whisper-large-v3'), language: this.config.get<string>('STT_LANGUAGE', 'en') } };
    } catch (error: any) {
      if (error?.status === 429) throw new InternalServerErrorException('Speech service is busy. Please try again shortly.');
      if (error?.code === 'ETIMEDOUT' || error?.code === 'ECONNABORTED' || error?.code === 'timeout') throw new InternalServerErrorException('Speech transcription took too long. Please try again.');
      throw new InternalServerErrorException('Speech transcription is temporarily unavailable.');
    }
  }
}
