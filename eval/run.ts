import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { randomUUID } from 'crypto';
import { writeFile } from 'fs/promises';
import { join } from 'path';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { ConversationOrchestrator } from '../src/orchestrator/orchestrator.service';
import { KnowledgeService } from '../src/knowledge/knowledge.service';
import { LlmService } from '../src/llm/llm.service';
import questions from './questions.json';

const WAIT_MS = Number(process.env.EVAL_RATE_LIMIT_MS || 1500);
const MAX_TEXT = 6000;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const normalized = (value: string) => value.toLowerCase().replace(/[^a-z0-9$ ]/g, ' ');

function evaluate(expected: string, answer: string, answerable: boolean) {
  const actual = normalized(answer);
  if (!answerable) return /don't have|not have|not available|outside|knowledge base|cannot|can't|unable/i.test(answer) ? 'correct' : 'invented';
  const facts = normalized(expected).split(/[,;.]|\band\b/).map(x => x.trim()).filter(x => x.length > 3);
  return facts.some(fact => actual.includes(fact)) ? 'correct' : 'wrong';
}

async function main() {
  const planned = questions.length;
  console.log(`Evaluation plan: ${planned} orchestrator turns; up to ${planned} LLM calls and ${planned} embedding calls.`);
  console.log(`Rate limit: at least ${WAIT_MS}ms between turns. STT calls: 0.`);
  if ((process.env.EMBEDDING_PROVIDER || 'jina').toLowerCase() === 'jina' && !process.env.JINA_API_KEY) {
    throw new Error('Evaluation stopped: JINA_API_KEY is missing; no embedding requests were made.');
  }

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const prisma = app.get(PrismaService);
  const orchestrator = app.get(ConversationOrchestrator);
  const knowledge = app.get(KnowledgeService) as any;
  const llm = app.get(LlmService) as any;
  const testClientId = `eval-client-${randomUUID()}`;
  const testUserId = `eval-user-${randomUUID()}`;
  const conversationByPair = new Map<string, string>();
  let embeddingCalls = 0;
  let embeddingSuccesses = 0;
  const embeddingErrors: Array<{ status?: number; message: string }> = [];
  let searchStart = 0;
  const searchTimes: number[] = [];
  const llmTimes: number[] = [];
  const originalEmbed = knowledge.embed?.bind(knowledge);
  if (originalEmbed) knowledge.embed = async (input: string) => { embeddingCalls++; const result = await originalEmbed(input); if (result) embeddingSuccesses++; else if (knowledge.lastEmbeddingError) embeddingErrors.push(knowledge.lastEmbeddingError); return result; };
  const originalSearch = knowledge.search.bind(knowledge);
  knowledge.search = async (...args: any[]) => { searchStart = Date.now(); try { return await originalSearch(...args); } finally { searchTimes.push(Date.now() - searchStart); } };
  const timeLlm = (original: (...args: any[]) => Promise<any>) => async (...args: any[]) => { const started = Date.now(); try { return await original(...args); } finally { llmTimes.push(Date.now() - started); } };
  llm.ask = timeLlm(llm.ask.bind(llm));
  llm.askGrounded = timeLlm(llm.askGrounded.bind(llm));

  try {
    await prisma.client.create({ data: { id: testClientId, name: 'Evaluation Client' } });
    await prisma.user.create({ data: { id: testUserId, email: `${testUserId}@invalid.local`, passwordHash: 'evaluation-only', name: 'Ashmit', clientId: testClientId } });
    await knowledge.ingest(testClientId, 'Evaluation knowledge', await (await import('fs/promises')).readFile(join(process.cwd(), 'knowledge', 'acme-support.txt'), 'utf8'));
    const results: any[] = [];
    for (const item of questions as any[]) {
      const pair = item.followUpOf || item.id;
      const conversationId = conversationByPair.get(pair) || randomUUID();
      if (!item.followUpOf) conversationByPair.set(item.id, conversationId);
      const beforeEmbeddings = embeddingCalls;
      const started = Date.now();
      const output = await orchestrator.process({ phone: 'evaluation', clientId: testClientId, userId: testUserId, userName: 'Ashmit', conversationId, transcript: item.question.slice(0, MAX_TEXT) });
      const elapsedMs = Date.now() - started;
      const answer = output.text || '';
      results.push({ id: item.id, question: item.question, expectedFact: item.expectedFact, actualAnswer: answer, result: evaluate(item.expectedFact, answer, item.answerable), search: embeddingCalls > beforeEmbeddings ? (embeddingSuccesses > beforeEmbeddings ? 'embeddings' : 'keyword fallback') : 'not searched', elapsedMs });
      await sleep(WAIT_MS);
    }
    const sorted = results.map(x => x.elapsedMs).sort((a,b) => a-b);
    const median = (values: number[]) => values.length ? [...values].sort((a,b)=>a-b)[Math.floor(values.length / 2)] : null;
    const output = { generatedAt: new Date().toISOString(), testClientId, callsMade: results.length, embeddingCalls, embeddingSuccesses, embeddingErrors, correct: results.filter(x=>x.result==='correct').length, wrong: results.filter(x=>x.result==='wrong').length, invented: results.filter(x=>x.result==='invented').length, medianMs: sorted[Math.floor(sorted.length / 2)], slowestMs: sorted.at(-1), search: { calls: searchTimes.length, medianMs: median(searchTimes), slowestMs: searchTimes.length ? Math.max(...searchTimes) : null }, llm: { calls: llmTimes.length, medianMs: median(llmTimes), slowestMs: llmTimes.length ? Math.max(...llmTimes) : null }, results };
    const path = join(process.cwd(), 'eval', `results-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    await writeFile(path, JSON.stringify(output, null, 2), 'utf8');
    console.log(JSON.stringify({ path, correct: output.correct, wrong: output.wrong, invented: output.invented, embeddingCalls, embeddingSuccesses, search: output.search, llm: output.llm, medianMs: output.medianMs, slowestMs: output.slowestMs }, null, 2));
  } finally {
    await prisma.client.delete({ where: { id: testClientId } }).catch(() => undefined);
    await app.close();
  }
}

main().catch(error => { console.error(error instanceof Error ? error.message : 'Evaluation failed'); process.exitCode = 1; });
