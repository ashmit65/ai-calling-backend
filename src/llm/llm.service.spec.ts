import OpenAI from 'openai';
import { LlmService } from './llm.service';

jest.mock('openai');

const mockedOpenAI = OpenAI as jest.MockedClass<typeof OpenAI>;

describe('LlmService Groq client', () => {
  const create = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockedOpenAI.mockImplementation(() => ({
      chat: { completions: { create } },
    } as unknown as OpenAI));
    process.env.GROQ_API_KEY = 'test-key';
    process.env.GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
    process.env.GROQ_MODEL = 'openai/gpt-oss-120b';
  });

  it('configures the OpenAI SDK for Groq and returns a reply', async () => {
    create.mockResolvedValue({ choices: [{ message: { content: 'Hello' } }], usage: { prompt_tokens: 2, completion_tokens: 3 } });
    const service = new LlmService();
    const result = await service.ask('hello');
    expect(mockedOpenAI).toHaveBeenCalledWith({ apiKey: 'test-key', baseURL: 'https://api.groq.com/openai/v1', timeout: 10000 });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ model: 'openai/gpt-oss-120b', max_tokens: 300, reasoning_effort: 'low' }));
    expect(result).toEqual({ response: 'Hello', tokenCount: 5 });
  });

  it('returns a friendly rate-limit fallback without logging the transcript', async () => {
    create.mockRejectedValue({ status: 429 });
    const warn = jest.spyOn((console as any), 'warn').mockImplementation(() => undefined);
    const result = await new LlmService().ask('private transcript');
    expect(result.response).toContain('too many requests');
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('private transcript'));
    warn.mockRestore();
  });

  it('returns a friendly timeout fallback', async () => {
    create.mockRejectedValue({ code: 'ETIMEDOUT' });
    await expect(new LlmService().ask('hello')).resolves.toMatchObject({ response: expect.stringContaining('too long') });
  });

  it('passes bounded conversation history to the LLM', async () => {
    create.mockResolvedValue({ choices: [{ message: { content: 'Hi Ashmit' } }], usage: {} });
    await new LlmService().ask('How can you help?', [{ transcript: 'Hello', reply: 'Hi' }], 'Ashmit');
    expect(create.mock.calls[0][0].messages[1].content).toContain('User: Hello');
    expect(create.mock.calls[0][0].messages[1].content).toContain('Current user message: How can you help?');
  });
});
