export type BookmarkStatus = "unread" | "read" | "discarded" | "archived";

export type Recommendation = "read_now" | "keep" | "discard" | "recheck_later";

export type BookmarkSource = "manual" | "x-api";

export interface BookmarkAnalysis {
  relevanceScore: number;
  confidence: number;
  recommendation: Recommendation;
  reasoning: string;
  tags: string[];
  analyzedAt: string;
  nextReviewAt: string;
  model: string;
}

export interface Bookmark {
  id: string;
  url: string;
  title: string;
  author?: string;
  excerpt?: string;
  source?: BookmarkSource;
  externalId?: string;
  bookmarkedAt?: string;
  firstSeenAt?: string;
  lastSeenAt?: string;
  lastSyncedAt?: string;
  tweetCreatedAt?: string;
  addedAt: string;
  status: BookmarkStatus;
  readAt?: string;
  discardedAt?: string;
  lastTouchedAt?: string;
  analysis?: BookmarkAnalysis;
}

export interface ActivityEvent {
  id: string;
  bookmarkId?: string;
  type: "imported" | "read" | "discarded" | "restored" | "analyzed" | "reminded" | "synced";
  at: string;
  details?: Record<string, unknown>;
}

export interface SyncRun {
  source: BookmarkSource;
  startedAt: string;
  finishedAt: string;
  imported: number;
  skipped: number;
  error?: string;
}

export interface DaemonStatus {
  startedAt: string;
  apiPort: number;
  xSyncEnabled: boolean;
  syncIntervalMs: number;
  reminderIntervalMs: number;
  lastSync?: SyncRun;
  lastReminderAt?: string;
  runningJobs: string[];
}

export interface DashboardStats {
  total: number;
  unread: number;
  read: number;
  discarded: number;
  archived: number;
  addedToday: number;
  completedToday: number;
  backlogDeltaToday: number;
  sevenDayAdded: number;
  sevenDayCompleted: number;
  sevenDayDelta: number;
  dailyGoal: number;
  goalRemaining: number;
  health: "shrinking" | "flat" | "growing";
}

export interface DailyPlan {
  generatedAt: string;
  goal: number;
  stats: DashboardStats;
  bookmarks: Bookmark[];
}

export interface ReminderPayload {
  subject: string;
  body: string;
  plan: DailyPlan;
}

export interface ImportBookmarkInput {
  url: string;
  title?: string;
  author?: string;
  excerpt?: string;
  source?: BookmarkSource;
  externalId?: string;
  bookmarkedAt?: string;
  firstSeenAt?: string;
  lastSeenAt?: string;
  lastSyncedAt?: string;
  tweetCreatedAt?: string;
}
