import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';
import type { ReasoningEffort } from 'openai/resources/shared';

export interface LlmResult {
  response: string;
  tokenCount: number;
}

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private readonly client: OpenAI;
  private readonly reasoningEffort: ReasoningEffort;

  constructor() {
    const configuredEffort = process.env.GROQ_REASONING_EFFORT;
    const allowedEfforts: ReasoningEffort[] = [
      'none',
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh',
    ];
    this.reasoningEffort = allowedEfforts.includes(configuredEffort as ReasoningEffort)
      ? (configuredEffort as ReasoningEffort)
      : 'low';
    this.client = new OpenAI({
      apiKey: process.env.GROQ_API_KEY,
      baseURL: process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1',
      timeout: 10000,
    });
  }

  async ask(transcript: string, history: Array<{ transcript: string | null; reply: string | null }> = [], userName?: string | null): Promise<LlmResult> {
    try {
      const completion = await this.client.chat.completions.create({
        model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
        max_tokens: 300,
        reasoning_effort: this.reasoningEffort,
        messages: [
          {
            role: 'system',
            content:
              'Reply naturally in 1-2 spoken sentences. Do not say the words knowledge base. Offer only to answer supported questions. Claim no other actions or capabilities, and never return an empty response.',
          },
          {
            role: 'user',
            content: `${history.map(turn => `User: ${turn.transcript || ''}\nAssistant: ${turn.reply || ''}`).join('\n').slice(-6000)}\nCurrent user message: ${transcript}`,
          },
        ],
      });
      this.logger.log(`Groq finish_reason=${completion.choices?.[0]?.finish_reason ?? 'unknown'}`);

      const response =
        completion.choices?.[0]?.message?.content?.trim() ||
        'I apologize, I could not generate a response.';

      const tokenCount =
        (completion.usage?.prompt_tokens ?? 0) +
        (completion.usage?.completion_tokens ?? 0);

      return { response, tokenCount };
    } catch (error: unknown) {
      return this.fallback(error);
    }
  }

  async askGrounded(question: string, context: string): Promise<LlmResult> {
    return this.askWithSystem(
      question,
      `You are a customer support agent. Answer only using the supplied context. Never use general knowledge or guess. If the context does not answer the question, say: I don't have that information available.\n\nSupplied context:\n${context}`,
    );
  }

  private async askWithSystem(transcript: string, system: string): Promise<LlmResult> {
    try {
      const completion = await this.client.chat.completions.create({ model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b', max_tokens: 300, reasoning_effort: this.reasoningEffort, messages: [{ role: 'system', content: system }, { role: 'user', content: transcript }] });
      this.logger.log(`Groq finish_reason=${completion.choices?.[0]?.finish_reason ?? 'unknown'}`);
      return { response: completion.choices?.[0]?.message?.content?.trim() || 'I apologize, I could not generate a response.', tokenCount: (completion.usage?.prompt_tokens ?? 0) + (completion.usage?.completion_tokens ?? 0) };
    } catch (error: unknown) {
      return this.fallback(error);
    }
  }

  private fallback(error: unknown): LlmResult {
    const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
    if (status === 429) {
      const headers = (error as any)?.headers;
      const retryAfter = typeof headers?.get === 'function' ? headers.get('retry-after') : headers?.['retry-after'];
      this.logger.warn(`Groq rate limit hit; retry after ${retryAfter || 'unknown'}`);
      return { response: 'I’m receiving too many requests right now. Please try again in a moment.', tokenCount: 0 };
    }
    if (code === 'ETIMEDOUT' || code === 'ECONNABORTED' || code === 'timeout') {
      return { response: 'The assistant took too long to respond. Please try again.', tokenCount: 0 };
    }
    this.logger.warn('Groq LLM request failed');
    return { response: 'I’m unable to respond right now. Please try again shortly.', tokenCount: 0 };
  }
}
