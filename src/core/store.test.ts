import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { BookmarkStore } from "./store";

async function createStore(): Promise<BookmarkStore> {
  const dir = await mkdtemp(join(tmpdir(), "bookmark-triage-"));
  return new BookmarkStore(join(dir, "bookmarks.json"), join(dir, "events.json"));
}

describe("BookmarkStore source imports", () => {
  it("does not invent bookmarkedAt for X API imports", async () => {
    const store = await createStore();

    const result = await store.importBookmarks([
      {
        url: "https://x.com/example/status/1",
        title: "A synced bookmark",
        source: "x-api",
        externalId: "1",
        firstSeenAt: "2026-05-08T12:00:00.000Z",
        tweetCreatedAt: "2026-05-01T12:00:00.000Z"
      }
    ]);

    expect(result.imported).toBe(1);
    expect(result.bookmarks[0].bookmarkedAt).toBeUndefined();
    expect(result.bookmarks[0].firstSeenAt).toBe("2026-05-08T12:00:00.000Z");
  });

  it("dedupes X API imports by source and external ID", async () => {
    const store = await createStore();

    await store.importBookmarks([
      {
        url: "https://x.com/example/status/1",
        title: "First title",
        source: "x-api",
        externalId: "1",
        firstSeenAt: "2026-05-08T12:00:00.000Z"
      }
    ]);
    const result = await store.importBookmarks([
      {
        url: "https://x.com/renamed/status/1",
        title: "Updated title",
        source: "x-api",
        externalId: "1",
        lastSeenAt: "2026-05-08T12:10:00.000Z"
      }
    ]);

    expect(result.imported).toBe(0);
    expect(result.skipped).toBe(1);
    expect(result.bookmarks).toHaveLength(1);
    expect(result.bookmarks[0].title).toBe("Updated title");
    expect(result.bookmarks[0].firstSeenAt).toBe("2026-05-08T12:00:00.000Z");
  });
});
