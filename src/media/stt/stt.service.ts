import { BadRequestException, Injectable, Inject } from '@nestjs/common';
import { STT_PROVIDER_TOKEN } from './stt.interface';
import type { IsttProvider, SttResponse } from './stt.interface';

@Injectable()
export class SttService {
  constructor(
    @Inject(STT_PROVIDER_TOKEN) private readonly provider: IsttProvider,
  ) {}

  /**
   * Transcribes raw audio buffer to text with metadata.
   * @param audio Buffer containing the audio bytes
   * @param mimeType Optional MIME type of the audio format (e.g. 'audio/wav')
   */
  async transcribe(audio: Buffer, mimeType?: string): Promise<SttResponse> {
    if (!audio || audio.length === 0) throw new BadRequestException('Audio input is empty.');
    if (audio.length > 25 * 1024 * 1024) throw new BadRequestException('Audio input exceeds the 25 MB limit.');
    const normalizedMimeType = mimeType?.split(';', 1)[0].trim().toLowerCase();
    if (!normalizedMimeType || !SUPPORTED_AUDIO_TYPES.has(normalizedMimeType)) {
      throw new BadRequestException('Unsupported audio format.');
    }
    return this.provider.transcribe(audio, normalizedMimeType);
  }
}

export const SUPPORTED_AUDIO_TYPES = new Set([
  'audio/flac', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a',
  'audio/ogg', 'audio/wav', 'audio/webm', 'video/mp4', 'video/webm',
]);
