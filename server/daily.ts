import { buildDailyPlan } from "../src/core/stats";
import { createServices } from "./services";

const { daemon, dailyGoal, store } = createServices(process.env);

if (daemon.status().xSyncEnabled) {
  await daemon.syncXBookmarks();
}

await daemon.analyzeDailyQueue();
await daemon.sendDailyReminder();

const [nextBookmarks, nextEvents] = await Promise.all([store.listBookmarks(), store.listEvents()]);
console.log(JSON.stringify(buildDailyPlan(nextBookmarks, nextEvents, dailyGoal), null, 2));
