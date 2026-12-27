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
    const text = (context.originalTranscript || context.transcript).trim();
    const startsWithGreeting = /^(hi|hello|hey|good morning|good afternoon|good evening)\b/i.test(text);
    const introducedName = [...(context.history || []).map((turn) => turn.transcript || ''), text].reverse().map((value) => value.match(/\b(?:my name is|i am|i'm)\s+([A-Za-z][A-Za-z'-]*)/i)?.[1]).find(Boolean);
    const incompleteIntroduction = /^(?:i am|i'm|my name is)\s*[.!?]?$/i.test(text);
    const conversational = startsWithGreeting || incompleteIntroduction || /\bwhat(?:'s| is) my name\b/i.test(text);
    const asksBusinessQuestion = /\b(hours?|open|price|pricing|cost|services?|support|product|appointment|book|schedule|where|when|refund|cancel|subscription)\b/i.test(text.replace(/^(hi|hello|hey|good morning|good afternoon|good evening)[,!.\s]*/i, ''));
    if (conversational && !asksBusinessQuestion) {
      if (incompleteIntroduction) return { text: 'Please repeat your name.', handler: 'rag', confidence: 1, metadata: { greeting: true } };
      const ask = (this.llm as any).ask;
      const fallback = introducedName ? `Hi ${introducedName}, I can answer questions covered by the knowledge base.` : 'Hello! I can answer questions covered by the knowledge base.';
      let response = fallback;
      if (typeof ask === 'function') {
        try { response = (await ask.call(this.llm, text, context.history, introducedName))?.response || fallback; } catch { response = fallback; }
      }
      return {
        text: response,
        handler: 'rag',
        confidence: 1,
        metadata: { greeting: true },
      };
    }
    const shortMessage = text.toLowerCase().replace(/[.!?]+$/, '').trim();
    if (/^(repeat|repeat that|can you repeat(?: yourself)?|say that again|say it again|come again|pardon|sorry what|what did you say)$/.test(shortMessage)) return { text: context.history?.at(-1)?.reply || 'There is nothing to repeat yet.', handler: 'rag', confidence: 1, metadata: { repeat: true } };
    if (/^(thanks|thank you)$/.test(shortMessage)) return { text: 'You’re welcome!', handler: 'rag', confidence: 1, metadata: { smallTalk: true } };
    if (/^(bye|goodbye|see you)$/.test(shortMessage)) return { text: 'Goodbye!', handler: 'rag', confidence: 1, metadata: { smallTalk: true } };
    if (/^what can you do$/.test(shortMessage)) return { text: 'Hi! How can I help?', handler: 'rag', confidence: 1, metadata: { smallTalk: true } };
    const matches = await this.knowledge.search(context.clientId, text);
    if (!matches.length) return { text: "I don't have that information available.", handler: 'rag', confidence: 0, metadata: { escalate: true } };
    const questionTerms = new Set(text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((term) => term.length > 3));
    const groundedMatches = matches.filter((match) => [...questionTerms].some((term) => match.content.toLowerCase().includes(term)));
    if (!groundedMatches.length) return { text: "I don't have that information available.", handler: 'rag', confidence: 0, metadata: { escalate: true } };
    if (/\b(contact|reach)\b/i.test(text)) return { text: 'Please contact Acme customer care for assistance with questions that are not covered in this knowledge base.', handler: 'rag', confidence: groundedMatches[0].score, metadata: { sources: groundedMatches.map((m) => m.documentId) } };
    const memory = (context.history || []).map((turn) => `User data: ${turn.transcript || ''}\nAssistant data: ${turn.reply || ''}`).join('\n');
    const result = await this.llm.askGrounded(context.transcript, `<knowledge-data>\n${groundedMatches.map((m) => m.content).join('\n')}\n</knowledge-data>\n<history-data>\n${memory}\n</history-data>`);
    return { text: result.response, handler: 'rag', confidence: groundedMatches[0].score, metadata: { tokenCount: result.tokenCount, sources: groundedMatches.map((m) => m.documentId) } };
  }
}
