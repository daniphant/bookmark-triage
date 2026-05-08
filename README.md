# Bookmark Triage

A local-first system for reducing a backlog of Twitter/X bookmarks. It helps pick a daily review set, score stale or still-useful bookmarks with an LLM, track whether the backlog is growing, and send reminders through a pluggable notification channel.

## Run

```bash
pnpm install
pnpm dev
```

Open `http://localhost:5173`.

## Daemon

The long-running process is the center of the system:

```bash
pnpm daemon
```

It serves the local API, starts scheduled X bookmark sync when `X_API_ACCESS_TOKEN` and `X_API_USER_ID` are configured, and keeps reminder/analysis jobs behind the same daemon runtime.

Useful daemon endpoints:

```bash
curl http://localhost:4317/api/daemon/status
curl -X POST http://localhost:4317/api/sync/x
curl -X POST http://localhost:4317/api/analyze/daily
curl -X POST http://localhost:4317/api/reminders/daily
```

For macOS login startup, copy `ops/com.daniphant.bookmark-triage.plist.example` to `~/Library/LaunchAgents/com.daniphant.bookmark-triage.plist`, fill in the X credentials under `EnvironmentVariables`, then load it with `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.daniphant.bookmark-triage.plist`.

For a schedulable daily run:

```bash
pnpm daily
```

That command analyzes the daily queue, writes cached analysis timestamps, and emits the reminder through the configured notification channel.

The API server uses Hono on Node, while the UI stays on Vite + React 19.

## X Sync

X does not expose the timestamp for when you bookmarked a Post. For X API imports, the app stores:

- `firstSeenAt`: when the daemon first observed the bookmark.
- `lastSeenAt`: when the daemon most recently observed the bookmark.
- `tweetCreatedAt`: the Post creation time from X, when requested.
- `bookmarkedAt`: only when the value is genuinely known, such as manual imports.

## Data Model

The V1 store is JSON on disk. Import bookmarks through the UI or the API:

```bash
curl -X POST http://localhost:4317/api/import \
  -H "content-type: application/json" \
  -d '[{"url":"https://x.com/example/status/1","title":"Useful thread","author":"@example","bookmarkedAt":"2026-05-01T12:00:00.000Z"}]'
```

## LLM Analysis

Set `USE_PI_ANALYZER=true` to use the Pi SDK path. Without it, the app uses a deterministic heuristic analyzer so the UI, cache, reminders, and tracking can run offline.

Analysis is cached per bookmark. Recent analyses are reused until `nextReviewAt`; old or low-confidence analyses are automatically eligible for re-evaluation.

## Agent-Friendly Operations

Core operations live under `src/core` and are independent of the UI:

- `BookmarkStore` persists bookmarks and activity.
- `BookmarkAnalyzer` scores relevance and produces action recommendations.
- `ReminderService` builds daily reminder payloads.
- `NotificationChannel` is the plug-in boundary for future Slack, Hermes, email, or desktop notifications.
