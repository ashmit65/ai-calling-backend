import { RagHandler } from './rag.handler';

describe('RagHandler conversational boundaries', () => {
  const knowledge = { search: jest.fn() };
  const llm = { ask: jest.fn(), askGrounded: jest.fn() };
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

  it('uses an introduced name through the LLM greeting path', async () => {
    llm.ask.mockResolvedValue({ response: 'Hi Ashmit, how can I help?', tokenCount: 4 });
    const result = await handler.handle({ transcript: 'Hello. I am Ashmit.', history: [], clientId: 'c', callId: 'x', phone: 'p' } as any);
    expect(llm.ask).toHaveBeenCalledWith('Hello. I am Ashmit.', [], 'Ashmit');
    expect(result.text).toContain('Ashmit');
  });

  it('does not use an account display name when none was introduced', async () => {
    llm.ask.mockResolvedValue({ response: 'Hello, how can I help?', tokenCount: 4 });
    const result = await handler.handle({ transcript: 'Hello', history: [], userName: 'Demo User', clientId: 'c', callId: 'x', phone: 'p' } as any);
    expect(llm.ask).toHaveBeenCalledWith('Hello', [], undefined);
    expect(result.text).not.toContain('Demo User');
  });

  it('lets the LLM answer a name question from conversation history', async () => {
    llm.ask.mockResolvedValue({ response: 'You said your name is Ashmit.', tokenCount: 5 });
    const result = await handler.handle({ transcript: "What's my name?", history: [{ transcript: 'Hello, I am Ashmit.', reply: 'Nice to meet you.' }], clientId: 'c', callId: 'x', phone: 'p' } as any);
    expect(llm.ask).toHaveBeenCalledWith("What's my name?", expect.any(Array), 'Ashmit');
    expect(result.text).toContain('Ashmit');
  });

  it.each(['I am.', "I'm.", 'My name is.'])('asks for an incomplete name to be repeated: %s', async (transcript) => {
    const result = await handler.handle({ transcript, history: [], clientId: 'c', callId: 'x', phone: 'p' } as any);
    expect(result.text).toBe('Please repeat your name.');
    expect(llm.ask).not.toHaveBeenCalled();
  });

  it('keeps a greeting natural without saying knowledge base', async () => {
    llm.ask.mockResolvedValue({ response: 'Hi! How can I help?', tokenCount: 4 });
    const result = await handler.handle({ transcript: 'Hello', history: [], clientId: 'c', callId: 'x', phone: 'p' } as any);
    expect(result.text).toBe('Hi! How can I help?');
    expect(result.text).not.toContain('knowledge base');
  });

  it.each(['Can you repeat?', 'Say that again.', 'Say it again.', 'What did you say?'])('repeats the distinct previous answer for %s', async (transcript) => {
    const result = await handler.handle({ originalTranscript: transcript, transcript: 'previous expanded text', history: [{ transcript: 'What are your hours?', reply: 'We are open Monday through Friday.' }], clientId: 'c', callId: 'x', phone: 'p' } as any);
    expect(result.text).toBe('We are open Monday through Friday.');
    expect(knowledge.search).not.toHaveBeenCalled();
  });
});
