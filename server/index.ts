import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { buildDailyPlan } from "../src/core/stats";
import { createServices } from "./services";

const importSchema = z.array(
  z.object({
    url: z.string().url(),
    title: z.string().optional(),
    author: z.string().optional(),
    excerpt: z.string().optional(),
    source: z.enum(["manual", "x-api"]).optional(),
    externalId: z.string().optional(),
    bookmarkedAt: z.string().optional(),
    firstSeenAt: z.string().optional(),
    lastSeenAt: z.string().optional(),
    lastSyncedAt: z.string().optional(),
    tweetCreatedAt: z.string().optional()
  })
);

const statusSchema = z.object({
  status: z.enum(["unread", "read", "discarded", "archived"])
});

const port = Number(process.env.PORT || 4317);
const { analyzer, daemon, dailyGoal, store } = createServices(process.env, port);

const app = new Hono();
app.use("/api/*", cors());

app.onError((error, context) => {
  const message = error instanceof Error ? error.message : "Unknown error";
  return context.json({ error: message }, 400);
});

app.get("/api/health", (context) => {
  return context.json({ ok: true });
});

app.get("/api/daemon/status", (context) => {
  return context.json(daemon.status());
});

app.get("/api/bookmarks", async (context) => {
  return context.json(await store.listBookmarks());
});

app.get("/api/dashboard", async (context) => {
  const [bookmarks, events] = await Promise.all([store.listBookmarks(), store.listEvents()]);
  return context.json(buildDailyPlan(bookmarks, events, dailyGoal));
});

app.post("/api/import", async (context) => {
  const input = importSchema.parse(await context.req.json());
  return context.json(await store.importBookmarks(input), 201);
});

app.patch("/api/bookmarks/:id/status", async (context) => {
  const { status } = statusSchema.parse(await context.req.json());
  return context.json(await store.setStatus(context.req.param("id"), status));
});

app.post("/api/bookmarks/:id/analyze", async (context) => {
  const bookmark = (await store.listBookmarks()).find((item) => item.id === context.req.param("id"));
  if (!bookmark) {
    return context.json({ error: "Bookmark not found" }, 404);
  }
  const analysis = await analyzer.analyze(bookmark);
  return context.json(await store.saveAnalysis(bookmark.id, analysis));
});

app.post("/api/analyze/daily", async (context) => {
  const analyzed = await daemon.analyzeDailyQueue();
  const nextBookmarks = await store.listBookmarks();
  const nextEvents = await store.listEvents();
  return context.json({ analyzed, plan: buildDailyPlan(nextBookmarks, nextEvents, dailyGoal) });
});

app.post("/api/sync/x", async (context) => {
  return context.json(await daemon.syncXBookmarks());
});

app.post("/api/reminders/daily", async (context) => {
  return context.json(await daemon.sendDailyReminder());
});

serve({ fetch: app.fetch, port }, () => {
  daemon.start();
  console.log(`Bookmark triage API listening on http://localhost:${port}`);
});
