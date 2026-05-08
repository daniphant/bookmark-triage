import { z } from "zod";
import type { Bookmark, BookmarkAnalysis } from "../shared/types";
import { addDays, daysBetween, nowIso } from "./date";

const analysisSchema = z.object({
  relevanceScore: z.number().min(0).max(1),
  confidence: z.number().min(0).max(1),
  recommendation: z.enum(["read_now", "keep", "discard", "recheck_later"]),
  reasoning: z.string().min(1),
  tags: z.array(z.string()).max(8)
});

export interface BookmarkAnalyzer {
  analyze(bookmark: Bookmark): Promise<BookmarkAnalysis>;
}

export function analysisIsFresh(bookmark: Bookmark, at = new Date()): boolean {
  if (!bookmark.analysis) return false;
  return new Date(bookmark.analysis.nextReviewAt) > at;
}

export class CachedAnalyzer {
  constructor(private readonly analyzer: BookmarkAnalyzer) {}

  async analyze(bookmark: Bookmark): Promise<BookmarkAnalysis> {
    if (analysisIsFresh(bookmark)) {
      return bookmark.analysis as BookmarkAnalysis;
    }
    return this.analyzer.analyze(bookmark);
  }
}

export class HeuristicAnalyzer implements BookmarkAnalyzer {
  async analyze(bookmark: Bookmark): Promise<BookmarkAnalysis> {
    const text = `${bookmark.title} ${bookmark.excerpt || ""}`.toLowerCase();
    const age = daysBetween(bookmark.bookmarkedAt || bookmark.firstSeenAt || bookmark.addedAt || bookmark.tweetCreatedAt || nowIso());
    const isTimely = /\b(today|launch|breaking|soon|deadline|event|version|release|202[0-9])\b/.test(text);
    const durable = /\b(guide|reference|pattern|architecture|paper|tool|course|docs|tutorial|example)\b/.test(text);
    const relevanceScore = clamp((durable ? 0.75 : 0.5) + (isTimely ? -0.18 : 0) - Math.min(0.35, age / 365));
    const recommendation =
      relevanceScore < 0.32 ? "discard" : relevanceScore > 0.72 ? "read_now" : age > 90 ? "recheck_later" : "keep";
    const nextReviewDays = recommendation === "discard" ? 14 : recommendation === "read_now" ? 7 : 30;

    return {
      relevanceScore,
      confidence: 0.58,
      recommendation,
      reasoning:
        recommendation === "discard"
          ? "Likely time-sensitive or stale compared with the current backlog."
          : recommendation === "read_now"
            ? "Looks durable enough to review soon and clear from the queue."
            : "Still plausible, but not urgent based on age and available text.",
      tags: inferTags(text),
      analyzedAt: nowIso(),
      nextReviewAt: addDays(new Date(), nextReviewDays).toISOString(),
      model: "heuristic-v1"
    };
  }
}

export class PiSdkAnalyzer implements BookmarkAnalyzer {
  constructor(
    private readonly provider: string,
    private readonly modelId: string
  ) {}

  async analyze(bookmark: Bookmark): Promise<BookmarkAnalysis> {
    const prompt = `Analyze this Twitter/X bookmark for a personal backlog triage system.

Return only valid JSON with keys: relevanceScore, confidence, recommendation, reasoning, tags.
recommendation must be one of: read_now, keep, discard, recheck_later.
Score relevance to today between 0 and 1.

Bookmark:
${JSON.stringify(
  {
    url: bookmark.url,
    title: bookmark.title,
    author: bookmark.author,
    excerpt: bookmark.excerpt,
    bookmarkedAt: bookmark.bookmarkedAt,
    firstSeenAt: bookmark.firstSeenAt,
    tweetCreatedAt: bookmark.tweetCreatedAt
  },
  null,
  2
)}`;

    const raw = await this.runPiPrompt(prompt);
    const parsed = analysisSchema.parse(extractJson(raw));
    const nextReviewDays = parsed.recommendation === "discard" ? 14 : parsed.recommendation === "read_now" ? 7 : 30;
    return {
      ...parsed,
      analyzedAt: nowIso(),
      nextReviewAt: addDays(new Date(), nextReviewDays).toISOString(),
      model: `pi:${this.provider}/${this.modelId}`
    };
  }

  private async runPiPrompt(prompt: string): Promise<string> {
    const [{ AuthStorage, ModelRegistry, SessionManager, createAgentSession }, { getModel }] = await Promise.all([
      import("@earendil-works/pi-coding-agent"),
      import("@earendil-works/pi-ai")
    ]);
    const authStorage = AuthStorage.create();
    const modelRegistry = ModelRegistry.create(authStorage);
    const findBuiltInModel = getModel as unknown as (provider: string, modelId: string) => unknown;
    const findConfiguredModel = modelRegistry.find as unknown as (provider: string, modelId: string) => unknown;
    const model = findBuiltInModel(this.provider, this.modelId) ?? findConfiguredModel(this.provider, this.modelId);
    const { session } = await createAgentSession({
      sessionManager: SessionManager.inMemory(),
      authStorage,
      modelRegistry,
      model: model as never,
      thinkingLevel: "off"
    });

    let text = "";
    const unsubscribe = session.subscribe((event: unknown) => {
      const typed = event as { type?: string; assistantMessageEvent?: { type?: string; delta?: string } };
      if (typed.type === "message_update" && typed.assistantMessageEvent?.type === "text_delta") {
        text += typed.assistantMessageEvent.delta || "";
      }
    });
    try {
      await session.prompt(prompt);
      await session.agent.waitForIdle();
      return text;
    } finally {
      unsubscribe();
      session.dispose();
    }
  }
}

export function createAnalyzerFromEnv(env: NodeJS.ProcessEnv): BookmarkAnalyzer {
  const heuristic = new HeuristicAnalyzer();
  if (env.USE_PI_ANALYZER !== "true") {
    return new CachedAnalyzer(heuristic);
  }
  return new CachedAnalyzer(new PiSdkAnalyzer(env.PI_PROVIDER || "anthropic", env.PI_MODEL || "claude-opus-4-5"));
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Pi analyzer did not return a JSON object");
  }
  return JSON.parse(trimmed.slice(start, end + 1));
}

function inferTags(text: string): string[] {
  const tags = new Set<string>();
  for (const [tag, pattern] of [
    ["ai", /\b(ai|llm|agent|model|prompt)\b/],
    ["engineering", /\b(code|software|architecture|api|database|frontend|backend)\b/],
    ["career", /\b(hiring|career|management|team|leadership)\b/],
    ["research", /\b(paper|study|research|benchmark)\b/],
    ["product", /\b(product|growth|design|market)\b/]
  ] as const) {
    if (pattern.test(text)) tags.add(tag);
  }
  return [...tags].slice(0, 5);
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, Number(value.toFixed(2))));
}
