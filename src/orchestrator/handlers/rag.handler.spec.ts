import { RagHandler } from './rag.handler';

describe('RagHandler conversational boundaries', () => {
  const knowledge = { search: jest.fn() };
  const llm = { askGrounded: jest.fn() };
  const handler = new RagHandler(knowledge as any, llm as any);

  beforeEach(() => jest.clearAllMocks());

  it('returns a friendly reply for a greeting', async () => {
    await expect(handler.handle({ transcript: 'Hello', clientId: 'c', callId: 'x', phone: 'p' } as any)).resolves.toMatchObject({ text: 'Hello! How can I help you today?' });
    expect(knowledge.search).not.toHaveBeenCalled();
  });

  it('returns a friendly reply for an introduction', async () => {
    await expect(handler.handle({ transcript: 'Hello, I am Asmit', clientId: 'c', callId: 'x', phone: 'p' } as any)).resolves.toMatchObject({ text: 'Hello! How can I help you today?' });
    expect(knowledge.search).not.toHaveBeenCalled();
  });

  it.each(['Hello. I am.', "Hello. I'm."])('greets incomplete introduction %s', async (transcript) => {
    await expect(handler.handle({ transcript, clientId: 'c', callId: 'x', phone: 'p' } as any)).resolves.toMatchObject({ text: 'Hello! How can I help you today?' });
  });

  it('routes a greeting with a business question to the knowledge base', async () => {
    knowledge.search.mockResolvedValue([]);
    const result = await handler.handle({ transcript: 'Hello, what are your hours?', clientId: 'c', callId: 'x', phone: 'p' } as any);
    expect(knowledge.search).toHaveBeenCalledWith('c', 'Hello, what are your hours?');
    expect(result.text).toContain("I don't have that information");
  });

  it('does not invent an answer for an unknown business question', async () => {
    knowledge.search.mockResolvedValue([]);
    const result = await handler.handle({ transcript: 'What is your secret product?', clientId: 'c', callId: 'x', phone: 'p' } as any);
    expect(result.text).toContain("I don't have that information");
    expect(llm.askGrounded).not.toHaveBeenCalled();
  });
});
