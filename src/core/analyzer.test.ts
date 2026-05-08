import { describe, expect, it, vi } from "vitest";
import type { Bookmark, BookmarkAnalysis } from "../shared/types";
import { CachedAnalyzer, analysisIsFresh } from "./analyzer";

const bookmark: Bookmark = {
  id: "bm_1",
  url: "https://x.com/example/status/1",
  title: "Guide to architecture",
  bookmarkedAt: "2026-05-01T12:00:00.000Z",
  addedAt: "2026-05-01T12:00:00.000Z",
  status: "unread"
};

const analysis: BookmarkAnalysis = {
  relevanceScore: 0.8,
  confidence: 0.7,
  recommendation: "read_now",
  reasoning: "Useful",
  tags: ["engineering"],
  analyzedAt: "2026-05-08T12:00:00.000Z",
  nextReviewAt: "2026-05-15T12:00:00.000Z",
  model: "test"
};

describe("analysis cache", () => {
  it("reuses fresh analysis and avoids another model call", async () => {
    const analyze = vi.fn().mockResolvedValue(analysis);
    const cached = new CachedAnalyzer({ analyze });
    const result = await cached.analyze({ ...bookmark, analysis });

    expect(result).toBe(analysis);
    expect(analyze).not.toHaveBeenCalled();
  });

  it("marks analysis stale after nextReviewAt", () => {
    expect(analysisIsFresh({ ...bookmark, analysis }, new Date("2026-05-16T12:00:00.000Z"))).toBe(false);
  });
});
