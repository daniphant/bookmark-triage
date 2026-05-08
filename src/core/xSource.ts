import { z } from "zod";
import type { ImportBookmarkInput } from "../shared/types";
import { nowIso } from "./date";

const xTweetSchema = z.object({
  id: z.string(),
  text: z.string().optional(),
  author_id: z.string().optional(),
  created_at: z.string().optional()
});

const xUserSchema = z.object({
  id: z.string(),
  username: z.string().optional(),
  name: z.string().optional()
});

const xBookmarksResponseSchema = z.object({
  data: z.array(xTweetSchema).optional(),
  includes: z
    .object({
      users: z.array(xUserSchema).optional()
    })
    .optional(),
  meta: z
    .object({
      next_token: z.string().optional()
    })
    .optional()
});

export interface XBookmarkSourceConfig {
  accessToken: string;
  userId: string;
  maxPages: number;
}

export interface BookmarkSourceResult {
  bookmarks: ImportBookmarkInput[];
}

export class XBookmarkSource {
  readonly source = "x-api" as const;

  constructor(private readonly config: XBookmarkSourceConfig) {}

  async fetchBookmarks(): Promise<BookmarkSourceResult> {
    const bookmarks: ImportBookmarkInput[] = [];
    let paginationToken: string | undefined;

    for (let page = 0; page < this.config.maxPages; page += 1) {
      const response = await this.fetchPage(paginationToken);
      const parsed = xBookmarksResponseSchema.parse(response);
      const users = new Map((parsed.includes?.users || []).map((user) => [user.id, user]));
      const seenAt = nowIso();

      for (const tweet of parsed.data || []) {
        const author = tweet.author_id ? users.get(tweet.author_id) : undefined;
        const username = author?.username;
        bookmarks.push({
          url: `https://x.com/${username || "i"}/status/${tweet.id}`,
          title: trimTitle(tweet.text || `X bookmark ${tweet.id}`),
          author: username ? `@${username}` : tweet.author_id,
          excerpt: tweet.text,
          source: "x-api",
          externalId: tweet.id,
          firstSeenAt: seenAt,
          lastSeenAt: seenAt,
          lastSyncedAt: seenAt,
          tweetCreatedAt: tweet.created_at
        });
      }

      paginationToken = parsed.meta?.next_token;
      if (!paginationToken) break;
    }

    return { bookmarks };
  }

  private async fetchPage(paginationToken?: string): Promise<unknown> {
    const url = new URL(`https://api.x.com/2/users/${this.config.userId}/bookmarks`);
    url.searchParams.set("max_results", "100");
    url.searchParams.set("tweet.fields", "created_at,author_id,text,entities,public_metrics");
    url.searchParams.set("expansions", "author_id");
    url.searchParams.set("user.fields", "username,name");
    if (paginationToken) {
      url.searchParams.set("pagination_token", paginationToken);
    }

    const response = await fetch(url, {
      headers: {
        authorization: `Bearer ${this.config.accessToken}`
      }
    });
    if (!response.ok) {
      throw new Error(`X bookmark sync failed: ${response.status} ${await response.text()}`);
    }
    return response.json();
  }
}

export function createXBookmarkSourceFromEnv(env: NodeJS.ProcessEnv): XBookmarkSource | undefined {
  if (!env.X_API_ACCESS_TOKEN || !env.X_API_USER_ID) {
    return undefined;
  }
  return new XBookmarkSource({
    accessToken: env.X_API_ACCESS_TOKEN,
    userId: env.X_API_USER_ID,
    maxPages: Number(env.X_SYNC_MAX_PAGES || 3)
  });
}

function trimTitle(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > 110 ? `${normalized.slice(0, 107)}...` : normalized;
}
