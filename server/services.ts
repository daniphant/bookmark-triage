import { resolve } from "node:path";
import { createAnalyzerFromEnv } from "../src/core/analyzer";
import { BookmarkDaemon } from "../src/core/daemon";
import { ConsoleNotificationChannel, ReminderService } from "../src/core/notifications";
import { BookmarkStore } from "../src/core/store";
import { createXBookmarkSourceFromEnv } from "../src/core/xSource";

export function createServices(env: NodeJS.ProcessEnv, apiPort = Number(env.PORT || 4317)) {
  const store = new BookmarkStore(
    resolve(env.BOOKMARK_STORE_PATH || "./data/bookmarks.json"),
    resolve(env.EVENT_STORE_PATH || "./data/events.json")
  );
  const analyzer = createAnalyzerFromEnv(env);
  const reminders = new ReminderService(new ConsoleNotificationChannel(), store);
  const dailyGoal = Number(env.TRIAGE_DAILY_GOAL || 3);
  const xSource = createXBookmarkSourceFromEnv(env);
  const daemon = new BookmarkDaemon(
    {
      apiPort,
      dailyGoal,
      syncIntervalMs: Number(env.X_SYNC_INTERVAL_MS || 10 * 60 * 1000),
      reminderIntervalMs: Number(env.REMINDER_INTERVAL_MS || 0)
    },
    store,
    analyzer,
    reminders,
    xSource
  );
  return { analyzer, daemon, dailyGoal, reminders, store, xSource };
}
