import { Injectable } from '@nestjs/common';
import { KnowledgeService } from '../../knowledge/knowledge.service';
import { LlmService } from '../../llm/llm.service';
import { ConversationContext } from '../interfaces/conversation-context.interface';
import { ConversationHandler, ConversationResponse } from '../interfaces/conversation-handler.interface';

@Injectable()
export class RagHandler implements ConversationHandler {
  constructor(private readonly knowledge: KnowledgeService, private readonly llm: LlmService) {}
  getIdentifier() { return 'rag' as const; }
  async handle(context: ConversationContext): Promise<ConversationResponse> {
    const text = context.transcript.trim();
    const startsWithGreeting = /^(hi|hello|hey|good morning|good afternoon|good evening)\b/i.test(text);
    const asksBusinessQuestion = /\b(hours?|open|price|pricing|cost|services?|support|product|appointment|book|schedule|where|when|what|how|can)\b/i.test(text.replace(/^(hi|hello|hey|good morning|good afternoon|good evening)[,!.\s]*/i, ''));
    if (startsWithGreeting && !asksBusinessQuestion) {
      return {
        text: 'Hello! How can I help you today?',
        handler: 'rag',
        confidence: 1,
        metadata: { greeting: true },
      };
    }
    const matches = await this.knowledge.search(context.clientId, context.transcript);
    if (!matches.length) return { text: "I don't have that information available. I'll connect you with customer care.", handler: 'rag', confidence: 0, actions: ['customer-care'], metadata: { escalate: true } };
    const result = await this.llm.askGrounded(context.transcript, matches.map((m) => m.content).join('\n'));
    return { text: result.response, handler: 'rag', confidence: matches[0].score, metadata: { tokenCount: result.tokenCount, sources: matches.map((m) => m.documentId) } };
  }
}
