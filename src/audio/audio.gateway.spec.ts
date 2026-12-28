import { AudioGateway } from './audio.gateway';

describe('AudioGateway', () => {
  afterEach(() => {
    delete process.env.API_KEY;
    delete process.env.API_KEY_CLIENT_ID;
  });

  it('rejects unauthenticated WebSocket connections when API_KEY is unset', () => {
    const gateway = new AudioGateway({} as any, {} as any, {} as any, { verify: jest.fn() } as any);
    const client = { id: 'unauthenticated', handshake: { auth: {} }, disconnect: jest.fn() };

    gateway.handleConnection(client);

    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('resets server conversation memory for new chat', () => {
    const gateway = new AudioGateway({} as any, {} as any, {} as any);
    const client = { data: { conversationId: 'old-id' } };
    gateway.handleNewChat(client);
    expect(client.data.conversationId).not.toBe('old-id');
    expect(client.data.conversationId).toEqual(expect.any(String));
  });

  it('accepts a WebSocket connection with a valid JWT', () => {
    const verify = jest.fn().mockReturnValue({ id: 'user-a', clientId: 'client-a' });
    const gateway = new AudioGateway({} as any, {} as any, {} as any, { verify } as any);
    const client = { id: 'authenticated', data: {}, handshake: { auth: { token: 'jwt' } }, disconnect: jest.fn(), emit: jest.fn() };

    gateway.handleConnection(client);

    expect(verify).toHaveBeenCalledWith('jwt');
    expect(client.data.user).toEqual({ id: 'user-a', clientId: 'client-a' });
    expect(client.disconnect).not.toHaveBeenCalled();
  });

  it('accepts a WebSocket connection with the configured API key', () => {
    process.env.API_KEY = 'server-only-key';
    process.env.API_KEY_CLIENT_ID = 'client-a';
    const gateway = new AudioGateway({} as any, {} as any, {} as any);
    const client = { id: 'api-key-client', data: {}, handshake: { auth: { apiKey: 'server-only-key' } }, disconnect: jest.fn(), emit: jest.fn() };

    gateway.handleConnection(client);

    expect(client.disconnect).not.toHaveBeenCalled();
  });

  it('sends generated text before TTS so it survives a speech failure', async () => {
    process.env.TTS_PROVIDER = 'elevenlabs';
    const sttService = {
      transcribe: jest.fn().mockResolvedValue({ transcript: 'What time is it?' }),
    };
    const orchestrator = {
      process: jest.fn().mockResolvedValue({ text: 'We are open until six.' }),
    };
    const ttsService = {
      synthesize: jest.fn().mockRejectedValue(new Error('TTS unavailable')),
    };
    const gateway = new AudioGateway(sttService, orchestrator, ttsService);
    const client = { id: 'test-client', data: { user: { id: 'user-a', clientId: 'client-a' } }, emit: jest.fn() };

    await gateway.handleAudio(client, Buffer.from('audio'));

    expect(client.emit.mock.calls.map(([event]) => event)).toEqual([
      'user-text',
      'ai-text',
      'audio-error',
    ]);
    expect(client.emit).toHaveBeenLastCalledWith('audio-error', {
      stage: 'speech',
      message:
        'Speech playback failed. Listening will resume.',
      code: 'failed',
      recoverable: false,
      retryAfterMs: undefined,
    });
    delete process.env.TTS_PROVIDER;
  });

  it('reports an empty transcript and skips conversation processing', async () => {
    const sttService = {
      transcribe: jest.fn().mockResolvedValue({ transcript: '  ' }),
    };
    const orchestrator = { process: jest.fn() };
    const ttsService = { synthesize: jest.fn() };
    const gateway = new AudioGateway(sttService, orchestrator, ttsService);
    const client = { id: 'test-client', emit: jest.fn() };

    await gateway.handleAudio(client, Buffer.from('audio'));

    expect(client.emit).toHaveBeenCalledWith('audio-error', {
      stage: 'transcription',
      message: 'No speech was detected. Try again and speak clearly.',
      code: 'empty_audio',
      recoverable: true,
    });
    expect(orchestrator.process).not.toHaveBeenCalled();
    expect(ttsService.synthesize).not.toHaveBeenCalled();
  });

  it('accepts legacy raw binary audio as WebM', async () => {
    const sttService = { transcribe: jest.fn().mockResolvedValue({ transcript: 'hello' }) };
    const orchestrator = { process: jest.fn().mockResolvedValue({ text: 'Hi' }) };
    const ttsService = { synthesize: jest.fn().mockResolvedValue({ audio: Buffer.from('audio') }) };
    const gateway = new AudioGateway(sttService, orchestrator, ttsService);
    const client = { id: 'test-client', data: { user: { id: 'user-a', clientId: 'client-a' } }, emit: jest.fn() };

    await gateway.handleAudio(client, Buffer.from('audio'));

    expect(sttService.transcribe).toHaveBeenCalledWith(Buffer.from('audio'), 'audio/webm');
  });
});
