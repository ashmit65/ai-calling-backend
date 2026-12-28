import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
} from '@nestjs/websockets';
import { Server } from 'socket.io';
import { Logger, Optional } from '@nestjs/common';
import { SttService } from '../media/stt/stt.service';
import { TtsService } from '../media/tts/tts.service';
import { ConversationOrchestrator } from '../orchestrator/orchestrator.service';
import { AuthService } from '../auth/auth.service';
import { randomUUID } from 'crypto';

@WebSocketGateway({ cors: { origin: '*' } })
export class AudioGateway {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(AudioGateway.name);

  constructor(
    private readonly sttService: SttService,
    private readonly orchestrator: ConversationOrchestrator,
    private readonly ttsService: TtsService,
    @Optional() private readonly authService?: AuthService,
  ) {}

  handleConnection(client: any) {
    const token = client.handshake?.auth?.token;
    const expectedKey = process.env.API_KEY;
    const clientKey = client.handshake?.auth?.apiKey || client.handshake?.headers?.['x-api-key'] || client.handshake?.query?.apiKey;
    if (token && this.authService) {
      try {
        client.data.user = this.authService.verify(token);
      } catch {
        client.disconnect(true);
        return;
      }
    } else if (!expectedKey || clientKey !== expectedKey) {
        this.logger.warn(
          `Unauthorized WebSocket connection rejected: ${client.id}`,
        );
        client.disconnect(true);
        return;
    } else {
      const apiKeyClientId = process.env.API_KEY_CLIENT_ID;
      if (!apiKeyClientId) {
        client.disconnect(true);
        return;
      }
      client.data.user = { clientId: apiKeyClientId };
    }
    client.emit('tts-mode', process.env.TTS_PROVIDER?.toLowerCase() || 'browser');
    this.logger.log(`Client authenticated & connected: ${client.id}`);
  }

  handleDisconnect(client: any) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('new-chat')
  handleNewChat(client: any) {
    client.data.conversationId = randomUUID();
  }

  @SubscribeMessage('audio')
  async handleAudio(client: any, payload: any) {
    this.logger.log(`Received audio payload from client: ${client.id}`);
    let stage: 'transcription' | 'conversation' | 'speech' = 'transcription';

    try {
      // 1. Convert incoming raw WebM/Ogg audio to text (STT)
      const isEnvelope = payload && typeof payload === 'object' && 'audio' in payload;
      const audioBuffer = Buffer.from(isEnvelope ? payload.audio : payload);
      const mimeType = isEnvelope ? payload.mimeType : 'audio/webm';
      const sttResult = await this.sttService.transcribe(audioBuffer, mimeType);

      if (!sttResult.transcript || sttResult.transcript.trim() === '') {
        this.logger.warn('Empty transcript received, skipping processing.');
        client.emit('audio-error', {
          stage,
          message: 'No speech was detected. Try again and speak clearly.',
          code: 'empty_audio',
          recoverable: true,
        });
        return;
      }

      const user = client.data?.user;
      if (!user?.id || !user?.clientId) {
        client.emit('audio-error', { stage: 'conversation', message: 'Please sign in again.', code: 'failed', recoverable: false });
        return;
      }

      // Send what the user said back to the frontend UI
      client.emit('user-text', sttResult.transcript);

      // 2. Process the text through the brain (Intent, NLP, and Logging)
      stage = 'conversation';
      const orchestratorResponse = await this.orchestrator.process({
        phone: client.id, // using client ID as phone number for local testing
        clientId: client.data?.user?.clientId,
        userId: user.id,
        conversationId: client.data.conversationId || (client.data.conversationId = randomUUID()),
        userName: user.name,
        transcript: sttResult.transcript,
      });

      client.emit('ai-text', orchestratorResponse.text);

      // Browser speechSynthesis is the default. ElevenLabs remains opt-in.
      if (process.env.TTS_PROVIDER?.toLowerCase() === 'elevenlabs') {
        stage = 'speech';
        const ttsResult = await this.ttsService.synthesize(orchestratorResponse.text);
        client.emit('audio-echo', ttsResult.audio);
      }

      this.logger.log(
        `Successfully streamed audio response back to ${client.id}`,
      );
    } catch (error: unknown) {
      const details = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Audio pipeline failed during ${stage}: ${details}`,
        stack,
      );

      const raw = error as any;
      const status = raw?.status ?? raw?.response?.status;
      const detailsLower = details.toLowerCase();
      const code = status === 429 || detailsLower.includes('rate limit') || detailsLower.includes('too many requests')
        ? 'rate_limit'
        : detailsLower.includes('timeout') || raw?.code === 'ETIMEDOUT' || raw?.code === 'ECONNABORTED'
          ? 'timeout'
          : 'failed';
      const recoverable = stage !== 'speech' && (code === 'rate_limit' || code === 'timeout' || stage === 'transcription');
      const message =
        stage === 'speech'
          ? 'Speech playback failed. Listening will resume.'
          : stage === 'conversation'
            ? 'I could not process that turn. Please try again.'
            : code === 'rate_limit'
              ? 'The speech service is busy. I will try again shortly.'
              : code === 'timeout'
                ? 'Speech processing took too long. Please try again.'
                : 'I could not hear that. Please try again.';
      client.emit('audio-error', { stage, message, code, recoverable, retryAfterMs: code === 'rate_limit' ? 3000 : undefined });
    }
  }
}
