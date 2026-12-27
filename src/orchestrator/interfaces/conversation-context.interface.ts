import { Intent } from '../../intent/intent.service';

export interface ConversationContext {
  clientId: string;
  callId?: string;
  phone: string;
  transcript: string;
  originalTranscript?: string;
  currentIntent?: Intent;
  confidence?: number;
  retryCount?: number;
  currentWorkflow?: string;
  metadata?: Record<string, any>;
  userName?: string | null;
  history?: Array<{ transcript: string | null; reply: string | null }>;
}
