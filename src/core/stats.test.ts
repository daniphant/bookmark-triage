import { describe, expect, it } from "vitest";
import type { ActivityEvent, Bookmark } from "../shared/types";
import { calculateStats, chooseDailyBookmarks } from "./stats";

const now = new Date("2026-05-08T12:00:00.000Z");

function bookmark(partial: Partial<Bookmark>): Bookmark {
  return {
    id: partial.id || "bm_1",
    url: partial.url || "https://x.com/example/status/1",
    title: partial.title || "Bookmark",
    bookmarkedAt: partial.bookmarkedAt || "2026-05-01T12:00:00.000Z",
    addedAt: partial.addedAt || "2026-05-01T12:00:00.000Z",
    status: partial.status || "unread",
    ...partial
  };
}

function event(partial: Partial<ActivityEvent>): ActivityEvent {
  return {
    id: partial.id || "evt_1",
    type: partial.type || "imported",
    at: partial.at || now.toISOString(),
    ...partial
  };
}

describe("calculateStats", () => {
  it("detects a growing backlog when imports exceed completed events", () => {
    const stats = calculateStats(
      [bookmark({ id: "a" }), bookmark({ id: "b", status: "read" })],
      [
        event({ id: "a", type: "imported" }),
        event({ id: "b", type: "imported" }),
        event({ id: "c", type: "imported" }),
        event({ id: "d", type: "read" })
      ],
      3,
      now
    );

    expect(stats.health).toBe("growing");
    expect(stats.sevenDayDelta).toBe(2);
    expect(stats.goalRemaining).toBe(2);
  });
});

describe("chooseDailyBookmarks", () => {
  it("prioritizes stale discard candidates for fast cleanup", () => {
    const picks = chooseDailyBookmarks(
      [
        bookmark({ id: "keep", bookmarkedAt: "2026-05-07T12:00:00.000Z" }),
        bookmark({
          id: "discard",
          bookmarkedAt: "2025-12-01T12:00:00.000Z",
          analysis: {
            relevanceScore: 0.1,
            confidence: 0.9,
            recommendation: "discard",
            reasoning: "Stale",
            tags: [],
            analyzedAt: "2026-05-07T12:00:00.000Z",
            nextReviewAt: "2026-05-21T12:00:00.000Z",
            model: "test"
          }
        })
      ],
      1,
      now
    );

    expect(picks[0].id).toBe("discard");
  });
});
