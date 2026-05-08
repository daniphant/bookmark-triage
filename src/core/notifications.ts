import type { DailyPlan, ReminderPayload } from "../shared/types";
import { nowIso } from "./date";
import type { BookmarkStore } from "./store";

export interface NotificationChannel {
  send(payload: ReminderPayload): Promise<void>;
}

export class ConsoleNotificationChannel implements NotificationChannel {
  async send(payload: ReminderPayload): Promise<void> {
    console.log(`\n${payload.subject}\n${payload.body}\n`);
  }
}

export class ReminderService {
  constructor(
    private readonly channel: NotificationChannel,
    private readonly store: BookmarkStore
  ) {}

  async sendDailyReminder(plan: DailyPlan): Promise<ReminderPayload> {
    const payload = buildReminderPayload(plan);
    await this.channel.send(payload);
    await this.store.appendEvent({ type: "reminded", at: nowIso(), details: { count: plan.bookmarks.length } });
    return payload;
  }
}

export function buildReminderPayload(plan: DailyPlan): ReminderPayload {
  const lines = plan.bookmarks.map((bookmark, index) => {
    const recommendation = bookmark.analysis?.recommendation || "needs_analysis";
    return `${index + 1}. ${bookmark.title} (${recommendation})\n   ${bookmark.url}`;
  });
  const direction =
    plan.stats.health === "growing"
      ? `Backlog is growing by ${plan.stats.sevenDayDelta} over 7 days.`
      : plan.stats.health === "shrinking"
        ? `Backlog is shrinking by ${Math.abs(plan.stats.sevenDayDelta)} over 7 days.`
        : "Backlog is flat over 7 days.";

  return {
    subject: `Bookmark triage: ${plan.stats.goalRemaining} left today`,
    body: [`Daily goal: ${plan.goal}`, direction, "", ...lines].join("\n").trim(),
    plan
  };
}
