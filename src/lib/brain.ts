import { prisma } from "./prisma";

const STOP_WORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "para",
  "com",
  "sem",
  "por",
  "uma",
  "uns",
  "que",
  "como",
  "mais",
  "sobre",
  "nos",
  "nas",
  "em",
  "no",
  "na",
  "os",
  "as",
  "um",
  "ola",
  "oi",
  "bom",
  "dia",
  "boa",
  "tarde",
  "noite",
  "tudo",
  "bem",
  "obrigado",
  "valeu",
  "the",
  "and",
  "for",
  "with",
  "hello",
  "hey",
]);

function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function extractKeywords(text: string): string[] {
  const words = normalizeText(text)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return Array.from(new Set(words)).slice(0, 40);
}

export function splitIntoChunks(content: string, maxChars = 750): string[] {
  const paragraphs = content
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [content.slice(0, maxChars)];

  const chunks: string[] = [];
  let current = "";

  for (const para of paragraphs) {
    if ((current + "\n\n" + para).length <= maxChars) {
      current = current ? `${current}\n\n${para}` : para;
    } else {
      if (current) chunks.push(current);
      if (para.length > maxChars) {
        for (let i = 0; i < para.length; i += maxChars) {
          chunks.push(para.slice(i, i + maxChars));
        }
        current = "";
      } else {
        current = para;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export async function indexBrainEntry(
  entryId: string,
  organizationId: string,
  content: string
) {
  await prisma.brainChunk.deleteMany({ where: { entryId } });
  const chunks = splitIntoChunks(content);
  if (chunks.length === 0) return;

  await prisma.brainChunk.createMany({
    data: chunks.map((chunk, idx) => ({
      entryId,
      organizationId,
      chunkIndex: idx,
      content: chunk,
      keywords: extractKeywords(chunk).join(","),
    })),
  });
}

export interface RetrievedSource {
  entryId: string;
  title: string;
  scope: string;
  folderPath: string;
  pmariaCode: string;
  sourceType: string;
  excerpt: string;
  score: number;
}

export async function retrieveBrainContext(params: {
  organizationId: string;
  userId?: string | null;
  pmariaTarget?: "COMPANY" | "PERSONAL" | "BOTH" | string;
  workspaceId?: string | null;
  projectId?: string | null;
  query: string;
  limit?: number;
  requireMatch?: boolean;
}): Promise<RetrievedSource[]> {
  const {
    organizationId,
    userId,
    pmariaTarget = "COMPANY",
    workspaceId,
    projectId,
    query,
    limit = 5,
    requireMatch = true,
  } = params;

  const queryTokens = extractKeywords(query);
  if (requireMatch && queryTokens.length === 0) {
    return [];
  }

  // Strict Dual-PMARIA privacy filter: never leak another user's Personal PMARIA!
  const ownershipConditions =
    pmariaTarget === "PERSONAL"
      ? userId
        ? [{ ownerUserId: userId }]
        : [{ id: "__none__" }]
      : pmariaTarget === "BOTH" && userId
      ? [
          {
            ownerUserId: null,
            OR: [
              { scope: "COMPANY" },
              ...(workspaceId ? [{ workspaceId }] : []),
              ...(projectId ? [{ projectId }] : []),
            ],
          },
          { ownerUserId: userId },
        ]
      : [
          {
            ownerUserId: null,
            OR: [
              { scope: "COMPANY" },
              ...(workspaceId ? [{ workspaceId }] : []),
              ...(projectId ? [{ projectId }] : []),
            ],
          },
        ];

  const entries = await prisma.brainEntry.findMany({
    where: {
      organizationId,
      OR: ownershipConditions,
    },
    include: { chunks: true },
    orderBy: { updatedAt: "desc" },
    take: 80,
  });

  const scored: RetrievedSource[] = [];

  for (const entry of entries) {
    const titleNorm = normalizeText(
      `${entry.title} ${entry.tags} ${entry.folderPath}`
    );
    const scopeBonus =
      projectId && entry.projectId === projectId
        ? 1.5
        : workspaceId && entry.workspaceId === workspaceId
        ? 0.8
        : 0.3;

    if (entry.chunks.length === 0) {
      const textNorm = normalizeText(entry.content);
      let hits = 0;
      for (const tok of queryTokens) {
        if (titleNorm.includes(tok)) hits += 3;
        if (textNorm.includes(tok)) hits += 1;
      }
      if (requireMatch && hits === 0) continue;
      scored.push({
        entryId: entry.id,
        title: entry.title,
        scope: entry.scope,
        folderPath: entry.folderPath,
        pmariaCode: entry.pmariaCode,
        sourceType: entry.sourceType,
        excerpt: entry.content.slice(0, 520),
        score: hits + scopeBonus,
      });
      continue;
    }

    let bestChunk = entry.chunks[0];
    let bestHits = 0;

    for (const chunk of entry.chunks) {
      const chunkNorm = normalizeText(chunk.content + " " + chunk.keywords);
      let hits = 0;
      for (const tok of queryTokens) {
        if (titleNorm.includes(tok)) hits += 3;
        if (chunkNorm.includes(tok)) hits += 1.5;
      }
      if (hits > bestHits) {
        bestHits = hits;
        bestChunk = chunk;
      }
    }

    if (requireMatch && bestHits === 0) continue;

    scored.push({
      entryId: entry.id,
      title: entry.title,
      scope: entry.scope,
      folderPath: entry.folderPath,
      pmariaCode: entry.pmariaCode,
      sourceType: entry.sourceType,
      excerpt: bestChunk.content.slice(0, 620),
      score: bestHits + scopeBonus,
    });
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
