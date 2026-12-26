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
        });
        return;
      }

      const user = client.data?.user;
      if (!user?.id || !user?.clientId) {
        client.emit('audio-error', { stage: 'conversation', message: 'User login is required to save chats.' });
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

      const message =
        stage === 'speech'
          ? 'Your text reply is ready, but speech audio could not be generated. Check the backend logs.'
          : stage === 'conversation'
            ? 'Your speech was transcribed, but the system could not process it. Check the backend logs.'
            : 'Speech could not be transcribed. Check the backend logs.';
      client.emit('audio-error', { stage, message });
    }
  }
}
