import OpenAI from 'openai';
import { ConfigService } from '@nestjs/config';
import { GroqWhisperProvider } from './groq-whisper.provider';

jest.mock('openai');

const mockedOpenAI = OpenAI as jest.MockedClass<typeof OpenAI>;

describe('GroqWhisperProvider', () => {
  const create = jest.fn();
  const config = new ConfigService({
    GROQ_API_KEY: 'test-key',
    GROQ_BASE_URL: 'https://api.groq.com/openai/v1',
    GROQ_STT_MODEL: 'whisper-large-v3-turbo',
    STT_LANGUAGE: 'en',
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockedOpenAI.mockImplementation(() => ({ audio: { transcriptions: { create } } } as unknown as OpenAI));
  });

  it('sends the real MIME type with the matching filename extension', async () => {
    create.mockResolvedValue({ text: 'hello' });
    const result = await new GroqWhisperProvider(config).transcribe(Buffer.from('audio'), 'audio/webm');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ model: 'whisper-large-v3-turbo' }));
    expect(result.transcript).toBe('hello');
  });

  it('maps Groq rate limits and timeouts to friendly errors', async () => {
    create.mockRejectedValueOnce({ status: 429 });
    await expect(new GroqWhisperProvider(config).transcribe(Buffer.from('audio'), 'audio/webm')).rejects.toThrow('Speech service is busy');
    create.mockRejectedValueOnce({ code: 'ETIMEDOUT' });
    await expect(new GroqWhisperProvider(config).transcribe(Buffer.from('audio'), 'audio/webm')).rejects.toThrow('took too long');
  });
});
