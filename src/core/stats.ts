import type { ActivityEvent, Bookmark, DashboardStats, DailyPlan } from "../shared/types";
import { daysAgo, isToday, nowIso } from "./date";

export function calculateStats(bookmarks: Bookmark[], events: ActivityEvent[], dailyGoal: number, at = new Date()): DashboardStats {
  const sevenDaysAgo = daysAgo(7, at);
  const completedTypes = new Set(["read", "discarded"]);
  const addedToday = events.filter((event) => event.type === "imported" && isToday(event.at, at)).length;
  const completedToday = events.filter((event) => completedTypes.has(event.type) && isToday(event.at, at)).length;
  const sevenDayAdded = events.filter((event) => event.type === "imported" && new Date(event.at) >= sevenDaysAgo).length;
  const sevenDayCompleted = events.filter((event) => completedTypes.has(event.type) && new Date(event.at) >= sevenDaysAgo).length;
  const sevenDayDelta = sevenDayAdded - sevenDayCompleted;

  return {
    total: bookmarks.length,
    unread: bookmarks.filter((bookmark) => bookmark.status === "unread").length,
    read: bookmarks.filter((bookmark) => bookmark.status === "read").length,
    discarded: bookmarks.filter((bookmark) => bookmark.status === "discarded").length,
    archived: bookmarks.filter((bookmark) => bookmark.status === "archived").length,
    addedToday,
    completedToday,
    backlogDeltaToday: addedToday - completedToday,
    sevenDayAdded,
    sevenDayCompleted,
    sevenDayDelta,
    dailyGoal,
    goalRemaining: Math.max(0, dailyGoal - completedToday),
    health: sevenDayDelta > 0 ? "growing" : sevenDayDelta < 0 ? "shrinking" : "flat"
  };
}

export function chooseDailyBookmarks(bookmarks: Bookmark[], goal: number, at = new Date()): Bookmark[] {
  return bookmarks
    .filter((bookmark) => bookmark.status === "unread")
    .sort((left, right) => scoreBookmark(right, at) - scoreBookmark(left, at))
    .slice(0, goal);
}

export function buildDailyPlan(bookmarks: Bookmark[], events: ActivityEvent[], dailyGoal: number): DailyPlan {
  const stats = calculateStats(bookmarks, events, dailyGoal);
  return {
    generatedAt: nowIso(),
    goal: dailyGoal,
    stats,
    bookmarks: chooseDailyBookmarks(bookmarks, dailyGoal)
  };
}

function scoreBookmark(bookmark: Bookmark, at: Date): number {
  const analysis = bookmark.analysis;
  const anchorDate = bookmark.bookmarkedAt || bookmark.firstSeenAt || bookmark.addedAt || bookmark.tweetCreatedAt || nowIso();
  const ageDays = Math.floor((at.getTime() - new Date(anchorDate).getTime()) / (24 * 60 * 60 * 1000));
  const staleBonus = Math.min(30, ageDays);
  const discardSignal = analysis?.recommendation === "discard" ? 35 : 0;
  const readSignal = analysis?.recommendation === "read_now" ? 25 : 0;
  const lowRelevance = analysis ? 20 - analysis.relevanceScore * 20 : 0;
  return staleBonus + discardSignal + readSignal + lowRelevance;
}
