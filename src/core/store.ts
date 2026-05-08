import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import type { ActivityEvent, Bookmark, BookmarkStatus, ImportBookmarkInput } from "../shared/types";
import { createId, stableBookmarkId } from "./id";
import { nowIso } from "./date";

const bookmarkSchema = z.object({
  id: z.string(),
  url: z.string().url(),
  title: z.string(),
  author: z.string().optional(),
  excerpt: z.string().optional(),
  source: z.enum(["manual", "x-api"]).optional(),
  externalId: z.string().optional(),
  bookmarkedAt: z.string().optional(),
  firstSeenAt: z.string().optional(),
  lastSeenAt: z.string().optional(),
  lastSyncedAt: z.string().optional(),
  tweetCreatedAt: z.string().optional(),
  addedAt: z.string(),
  status: z.enum(["unread", "read", "discarded", "archived"]),
  readAt: z.string().optional(),
  discardedAt: z.string().optional(),
  lastTouchedAt: z.string().optional(),
  analysis: z
    .object({
      relevanceScore: z.number(),
      confidence: z.number(),
      recommendation: z.enum(["read_now", "keep", "discard", "recheck_later"]),
      reasoning: z.string(),
      tags: z.array(z.string()),
      analyzedAt: z.string(),
      nextReviewAt: z.string(),
      model: z.string()
    })
    .optional()
});

const eventSchema = z.object({
  id: z.string(),
  bookmarkId: z.string().optional(),
  type: z.enum(["imported", "read", "discarded", "restored", "analyzed", "reminded", "synced"]),
  at: z.string(),
  details: z.record(z.string(), z.unknown()).optional()
});

export class BookmarkStore {
  constructor(
    private readonly bookmarkPath: string,
    private readonly eventPath: string
  ) {}

  async listBookmarks(): Promise<Bookmark[]> {
    return this.readJson(this.bookmarkPath, z.array(bookmarkSchema), []);
  }

  async listEvents(): Promise<ActivityEvent[]> {
    return this.readJson(this.eventPath, z.array(eventSchema), []);
  }

  async importBookmarks(inputs: ImportBookmarkInput[]): Promise<{ imported: number; skipped: number; bookmarks: Bookmark[] }> {
    const current = await this.listBookmarks();
    const now = nowIso();
    const next: Bookmark[] = [...current];
    let imported = 0;
    let skipped = 0;

    for (const input of inputs) {
      const existingIndex = next.findIndex((bookmark) => isSameBookmark(bookmark, input));
      if (existingIndex !== -1) {
        const existing = next[existingIndex];
        next[existingIndex] = {
          ...existing,
          title: input.title?.trim() || existing.title,
          author: input.author ?? existing.author,
          excerpt: input.excerpt ?? existing.excerpt,
          source: input.source ?? existing.source,
          externalId: input.externalId ?? existing.externalId,
          firstSeenAt: existing.firstSeenAt || input.firstSeenAt || existing.addedAt,
          lastSeenAt: input.lastSeenAt || now,
          lastSyncedAt: input.lastSyncedAt || now,
          tweetCreatedAt: input.tweetCreatedAt ?? existing.tweetCreatedAt,
          lastTouchedAt: now
        };
        skipped += 1;
        continue;
      }
      const bookmark: Bookmark = {
        id: stableBookmarkId(input.externalId && input.source ? `${input.source}:${input.externalId}` : input.url),
        url: input.url,
        title: input.title?.trim() || new URL(input.url).hostname,
        author: input.author,
        excerpt: input.excerpt,
        source: input.source || "manual",
        externalId: input.externalId,
        bookmarkedAt: input.bookmarkedAt || (input.source === "x-api" ? undefined : now),
        firstSeenAt: input.firstSeenAt || now,
        lastSeenAt: input.lastSeenAt || now,
        lastSyncedAt: input.lastSyncedAt,
        tweetCreatedAt: input.tweetCreatedAt,
        addedAt: now,
        status: "unread"
      };
      next.push(bookmark);
      imported += 1;
      await this.appendEvent({
        type: "imported",
        bookmarkId: bookmark.id,
        details: { url: bookmark.url, source: bookmark.source, externalId: bookmark.externalId }
      });
    }

    await this.writeBookmarks(next);
    return { imported, skipped, bookmarks: next };
  }

  async updateBookmark(id: string, patch: Partial<Bookmark>): Promise<Bookmark> {
    const bookmarks = await this.listBookmarks();
    const index = bookmarks.findIndex((bookmark) => bookmark.id === id);
    if (index === -1) {
      throw new Error(`Bookmark not found: ${id}`);
    }
    const updated = { ...bookmarks[index], ...patch, lastTouchedAt: nowIso() };
    bookmarks[index] = updated;
    await this.writeBookmarks(bookmarks);
    return updated;
  }

  async setStatus(id: string, status: BookmarkStatus): Promise<Bookmark> {
    const at = nowIso();
    const updated = await this.updateBookmark(id, {
      status,
      readAt: status === "read" ? at : undefined,
      discardedAt: status === "discarded" ? at : undefined
    });
    await this.appendEvent({
      type: status === "discarded" ? "discarded" : status === "read" ? "read" : "restored",
      bookmarkId: id
    });
    return updated;
  }

  async saveAnalysis(id: string, analysis: Bookmark["analysis"]): Promise<Bookmark> {
    const updated = await this.updateBookmark(id, { analysis });
    await this.appendEvent({ type: "analyzed", bookmarkId: id, details: { recommendation: analysis?.recommendation } });
    return updated;
  }

  async appendEvent(event: Omit<ActivityEvent, "id" | "at"> & { at?: string }): Promise<ActivityEvent> {
    const events = await this.listEvents();
    const nextEvent: ActivityEvent = {
      id: createId("evt"),
      at: event.at || nowIso(),
      ...event
    };
    events.push(nextEvent);
    await this.writeJson(this.eventPath, events);
    return nextEvent;
  }

  private async writeBookmarks(bookmarks: Bookmark[]): Promise<void> {
    await this.writeJson(this.bookmarkPath, bookmarks);
  }

  private async readJson<T>(path: string, schema: z.ZodType<T>, fallback: T): Promise<T> {
    try {
      const raw = await readFile(path, "utf8");
      return schema.parse(JSON.parse(raw));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return fallback;
      }
      throw error;
    }
  }

  private async writeJson(path: string, value: unknown): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  }
}

function isSameBookmark(bookmark: Bookmark, input: ImportBookmarkInput): boolean {
  if (bookmark.source && input.source && bookmark.externalId && input.externalId) {
    return bookmark.source === input.source && bookmark.externalId === input.externalId;
  }
  return bookmark.url === input.url;
}
