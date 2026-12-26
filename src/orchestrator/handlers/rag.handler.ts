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
    const asksBusinessQuestion = /\b(hours?|open|price|pricing|cost|services?|support|product|appointment|book|schedule|where|when|refund|cancel|subscription)\b/i.test(text.replace(/^(hi|hello|hey|good morning|good afternoon|good evening)[,!.\s]*/i, ''));
    if (startsWithGreeting && !asksBusinessQuestion) {
      const name = context.userName?.trim();
      const response = name ? `Hi ${name}, I can answer questions covered by the knowledge base.` : 'Hello! I can answer questions covered by the knowledge base.';
      return {
        text: response,
        handler: 'rag',
        confidence: 1,
        metadata: { greeting: true },
      };
    }
    const matches = await this.knowledge.search(context.clientId, context.transcript);
    if (!matches.length) return { text: "I don't have that information available. I can help with questions covered by the knowledge base.", handler: 'rag', confidence: 0, metadata: { escalate: true } };
    const questionTerms = new Set(text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((term) => term.length > 3));
    const groundedMatches = matches.filter((match) => [...questionTerms].some((term) => match.content.toLowerCase().includes(term)));
    if (!groundedMatches.length) return { text: "I don't have that information available. I can help with questions covered by the knowledge base.", handler: 'rag', confidence: 0, metadata: { escalate: true } };
    if (/\b(contact|reach)\b/i.test(text)) return { text: 'Please contact Acme customer care for assistance with questions that are not covered in this knowledge base.', handler: 'rag', confidence: groundedMatches[0].score, metadata: { sources: groundedMatches.map((m) => m.documentId) } };
    const memory = (context.history || []).map((turn) => `User data: ${turn.transcript || ''}\nAssistant data: ${turn.reply || ''}`).join('\n');
    const result = await this.llm.askGrounded(context.transcript, `<knowledge-data>\n${groundedMatches.map((m) => m.content).join('\n')}\n</knowledge-data>\n<history-data>\n${memory}\n</history-data>`);
    return { text: result.response, handler: 'rag', confidence: groundedMatches[0].score, metadata: { tokenCount: result.tokenCount, sources: groundedMatches.map((m) => m.documentId) } };
  }
}
