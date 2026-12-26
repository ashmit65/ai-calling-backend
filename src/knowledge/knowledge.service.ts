import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import OpenAI from 'openai';

export interface KnowledgeMatch { content: string; score: number; documentId: string }

@Injectable()
export class KnowledgeService {
  private embeddings?: OpenAI;
  public lastEmbeddingError?: { status?: number; message: string };
  constructor(private readonly prisma: PrismaService) {}

  async ingest(clientId: string, title: string, rawText: string) {
    if (!rawText?.trim()) throw new Error('Knowledge content cannot be empty');
    // Keep each FAQ question and its answer in the same retrieval chunk.
    // Documents should separate entries with a blank line.
    const chunks = rawText.split(/\r?\n\s*\r?\n/).map((x) => x.trim()).filter(Boolean);
    const db = this.prisma as any;
    const embedded = await Promise.all(chunks.map(async (content) => ({ clientId, content, terms: this.normalize(content), embedding: await this.embed(content, 'passage') })));
    return db.knowledgeDocument.create({
      data: { client: { connect: { id: clientId } }, title, rawText, chunks: { create: embedded } },
      include: { chunks: true },
    });
  }

  async search(clientId: string, query: string): Promise<KnowledgeMatch[]> {
    const queryEmbedding = await this.embed(query, 'query');
    const chunks = await (this.prisma as any).knowledgeChunk.findMany({ where: { clientId }, take: 100 });
    const useSemantic = Boolean(queryEmbedding && chunks.some((chunk) => Array.isArray(chunk.embedding)));
    const queryTerms = new Set(this.normalize(query).split(' ').filter((x) => x.length > 2));
    if (!queryTerms.size) return [];
    return chunks.map((chunk) => {
      const terms = new Set(chunk.terms.split(' '));
      const keywordScore = [...queryTerms].filter((term) => terms.has(term)).length / queryTerms.size;
      const semanticScore = queryEmbedding && Array.isArray(chunk.embedding) ? this.cosine(queryEmbedding, chunk.embedding) : 0;
      const score = useSemantic && Array.isArray(chunk.embedding) ? semanticScore * 0.8 + keywordScore * 0.2 : keywordScore;
      return { content: chunk.content, score, documentId: chunk.documentId };
    }).filter((match) => match.score >= (useSemantic ? 0.45 : 0.25)).sort((a, b) => b.score - a.score).slice(0, 4);
  }

  private async embed(input: string, inputType: 'query' | 'passage'): Promise<number[] | null> {
    try {
      if ((process.env.EMBEDDING_PROVIDER || 'jina').toLowerCase() !== 'jina' || !process.env.JINA_API_KEY) return null;
      this.embeddings ??= new OpenAI({ apiKey: process.env.JINA_API_KEY, baseURL: 'https://api.jina.ai/v1' });
      const result = await this.embeddings.embeddings.create({ model: process.env.EMBEDDING_MODEL || 'jina-embeddings-v5-text-small', input, task: inputType === 'query' ? 'retrieval.query' : 'retrieval.passage' } as any);
      return result.data[0]?.embedding || null;
    } catch (error: any) {
      this.lastEmbeddingError = { status: error?.status, message: error?.message || 'Embedding request failed' };
      return null;
    }
  }

  private cosine(a: number[], b: number[]) {
    if (a.length !== b.length || !a.length) return 0;
    let dot = 0, left = 0, right = 0;
    for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; left += a[i] ** 2; right += b[i] ** 2; }
    return left && right ? dot / (Math.sqrt(left) * Math.sqrt(right)) : 0;
  }

  async list(clientId: string) {
    return (this.prisma as any).knowledgeDocument.findMany({ where: { clientId }, select: { id: true, title: true, sourceType: true, status: true, createdAt: true, _count: { select: { chunks: true } } }, orderBy: { createdAt: 'desc' } });
  }

  async remove(clientId: string, documentId: string) {
    return (this.prisma as any).knowledgeDocument.deleteMany({ where: { id: documentId, clientId } });
  }

  async reindex(clientId: string) {
    const db = this.prisma as any;
    const chunks = await db.knowledgeChunk.findMany({ where: { clientId }, select: { id: true, content: true } });
    for (const chunk of chunks) await db.knowledgeChunk.update({ where: { id: chunk.id }, data: { embedding: await this.embed(chunk.content, 'passage') } });
    return { indexed: chunks.length };
  }

  private normalize(value: string) { return value.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
}
