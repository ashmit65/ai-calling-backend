import { RagHandler } from './rag.handler';

describe('RagHandler conversational boundaries', () => {
  const knowledge = { search: jest.fn() };
  const llm = { askGrounded: jest.fn() };
  const handler = new RagHandler(knowledge as any, llm as any);

  beforeEach(() => jest.clearAllMocks());

  it('returns a friendly reply for a greeting', async () => {
    await expect(handler.handle({ transcript: 'Hello', clientId: 'c', callId: 'x', phone: 'p' } as any)).resolves.toMatchObject({ text: expect.stringContaining('knowledge base') });
    expect(knowledge.search).not.toHaveBeenCalled();
  });

  it('returns a friendly reply for an introduction', async () => {
    await expect(handler.handle({ transcript: 'Hello, I am Asmit', clientId: 'c', callId: 'x', phone: 'p', userName: 'Asmit' } as any)).resolves.toMatchObject({ text: expect.stringContaining('Asmit') });
    expect(knowledge.search).not.toHaveBeenCalled();
  });

  it.each(['Hello. I am.', "Hello. I'm."])('greets incomplete introduction %s', async (transcript) => {
    await expect(handler.handle({ transcript, clientId: 'c', callId: 'x', phone: 'p' } as any)).resolves.toMatchObject({ text: expect.stringContaining('knowledge base') });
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

  it('answers small talk with supported capabilities and no transfer claim', async () => {
    const result = await handler.handle({ transcript: 'Good morning, how can you help?', clientId: 'c', callId: 'x', phone: 'p' } as any);
    expect(result.text).toContain('knowledge base');
    expect(result.text).not.toContain('connect');
  });

  it('does not answer a question from unrelated retrieved text', async () => {
    knowledge.search.mockResolvedValue([{ content: 'Hours are Monday through Friday.', score: 0.9, documentId: 'd' }]);
    const result = await handler.handle({ transcript: 'What is your uptime guarantee?', clientId: 'c', callId: 'x', phone: 'p' } as any);
    expect(result.text).toContain("I don't have that information");
    expect(llm.askGrounded).not.toHaveBeenCalled();
  });
});
