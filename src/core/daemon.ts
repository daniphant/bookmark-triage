import type { BookmarkAnalyzer } from "./analyzer";
import { nowIso } from "./date";
import type { ReminderPayload } from "../shared/types";
import { buildDailyPlan } from "./stats";
import type { BookmarkStore } from "./store";
import type { XBookmarkSource } from "./xSource";
import type { DaemonStatus, SyncRun } from "../shared/types";
import type { ReminderService } from "./notifications";

export interface BookmarkDaemonConfig {
  apiPort: number;
  dailyGoal: number;
  syncIntervalMs: number;
  reminderIntervalMs: number;
}

export class BookmarkDaemon {
  private readonly startedAt = nowIso();
  private readonly runningJobs = new Set<string>();
  private lastSync?: SyncRun;
  private lastReminderAt?: string;
  private syncTimer?: NodeJS.Timeout;
  private reminderTimer?: NodeJS.Timeout;

  constructor(
    private readonly config: BookmarkDaemonConfig,
    private readonly store: BookmarkStore,
    private readonly analyzer: BookmarkAnalyzer,
    private readonly reminders: ReminderService,
    private readonly xSource?: XBookmarkSource
  ) {}

  start(): void {
    if (this.xSource && this.config.syncIntervalMs > 0) {
      void this.syncXBookmarks();
      this.syncTimer = setInterval(() => void this.syncXBookmarks(), this.config.syncIntervalMs);
    }
    if (this.config.reminderIntervalMs > 0) {
      this.reminderTimer = setInterval(() => void this.sendDailyReminder(), this.config.reminderIntervalMs);
    }
  }

  stop(): void {
    if (this.syncTimer) clearInterval(this.syncTimer);
    if (this.reminderTimer) clearInterval(this.reminderTimer);
  }

  status(): DaemonStatus {
    return {
      startedAt: this.startedAt,
      apiPort: this.config.apiPort,
      xSyncEnabled: Boolean(this.xSource),
      syncIntervalMs: this.config.syncIntervalMs,
      reminderIntervalMs: this.config.reminderIntervalMs,
      lastSync: this.lastSync,
      lastReminderAt: this.lastReminderAt,
      runningJobs: [...this.runningJobs]
    };
  }

  async syncXBookmarks(): Promise<SyncRun> {
    if (!this.xSource) {
      throw new Error("X bookmark source is not configured. Set X_API_ACCESS_TOKEN and X_API_USER_ID.");
    }
    const xSource = this.xSource;
    return this.runExclusive("x-sync", async () => {
      const startedAt = nowIso();
      try {
        const result = await xSource.fetchBookmarks();
        const imported = await this.store.importBookmarks(result.bookmarks);
        const finishedAt = nowIso();
        this.lastSync = {
          source: "x-api",
          startedAt,
          finishedAt,
          imported: imported.imported,
          skipped: imported.skipped
        };
        await this.store.appendEvent({
          type: "synced",
          details: {
            source: "x-api",
            imported: imported.imported,
            skipped: imported.skipped,
            fetched: result.bookmarks.length
          }
        });
        return this.lastSync;
      } catch (error) {
        const finishedAt = nowIso();
        this.lastSync = {
          source: "x-api",
          startedAt,
          finishedAt,
          imported: 0,
          skipped: 0,
          error: error instanceof Error ? error.message : "Unknown sync error"
        };
        return this.lastSync;
      }
    });
  }

  async analyzeDailyQueue(): Promise<number> {
    return this.runExclusive("analysis", async () => {
      const [bookmarks, events] = await Promise.all([this.store.listBookmarks(), this.store.listEvents()]);
      const plan = buildDailyPlan(bookmarks, events, this.config.dailyGoal);
      let analyzed = 0;
      for (const bookmark of plan.bookmarks) {
        const analysis = await this.analyzer.analyze(bookmark);
        await this.store.saveAnalysis(bookmark.id, analysis);
        analyzed += 1;
      }
      return analyzed;
    });
  }

  async sendDailyReminder(): Promise<ReminderPayload> {
    return this.runExclusive("reminder", async () => {
      const [bookmarks, events] = await Promise.all([this.store.listBookmarks(), this.store.listEvents()]);
      const payload = await this.reminders.sendDailyReminder(buildDailyPlan(bookmarks, events, this.config.dailyGoal));
      this.lastReminderAt = nowIso();
      return payload;
    });
  }

  private async runExclusive<T>(job: string, run: () => Promise<T>): Promise<T> {
    if (this.runningJobs.has(job)) {
      throw new Error(`Job already running: ${job}`);
    }
    this.runningJobs.add(job);
    try {
      return await run();
    } finally {
      this.runningJobs.delete(job);
    }
  }
}
