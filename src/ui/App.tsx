import { useEffect, useMemo, useState, useTransition } from "react";
import type { ReactNode } from "react";
import { Archive, Bell, BookOpenCheck, Check, ClipboardList, ExternalLink, Flame, RefreshCw, Trash2, Upload } from "lucide-react";
import type { Bookmark, DailyPlan, ImportBookmarkInput } from "../shared/types";
import { analyzeDaily, fetchPlan, importBookmarks, sendDailyReminder, setBookmarkStatus } from "./api";

const sampleImport = JSON.stringify(
  [
    {
      url: "https://x.com/example/status/123",
      title: "A durable thread about agent evaluation loops",
      author: "@example",
      excerpt: "A practical guide to judging whether agent outputs are improving over time.",
      bookmarkedAt: "2026-05-01T12:00:00.000Z"
    }
  ],
  null,
  2
);

export function App() {
  const [plan, setPlan] = useState<DailyPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importText, setImportText] = useState(sampleImport);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const load = () => {
    fetchPlan()
      .then(setPlan)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Failed to load"));
  };

  useEffect(() => {
    load();
  }, []);

  const focused = plan?.bookmarks[0];
  const remaining = plan?.bookmarks.slice(1) ?? [];
  const trendCopy = useMemo(() => {
    if (!plan) return "";
    if (plan.stats.health === "growing") return `+${plan.stats.sevenDayDelta} this week`;
    if (plan.stats.health === "shrinking") return `${plan.stats.sevenDayDelta} this week`;
    return "flat this week";
  }, [plan]);

  const runAction = (action: () => Promise<unknown>, success: string) => {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      try {
        await action();
        setMessage(success);
        load();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Action failed");
      }
    });
  };

  const onImport = () => {
    runAction(async () => {
      const parsed = JSON.parse(importText) as ImportBookmarkInput[];
      const result = await importBookmarks(parsed);
      setMessage(`Imported ${result.imported}, skipped ${result.skipped}.`);
    }, "Import finished.");
  };

  const onStatus = (bookmark: Bookmark, status: Bookmark["status"]) => {
    runAction(() => setBookmarkStatus(bookmark.id, status), status === "discarded" ? "Bookmark discarded." : "Bookmark updated.");
  };

  return (
    <main className="shell">
      <section className="topbar">
        <div>
          <p className="eyebrow">Bookmark Triage</p>
          <h1>Three decisions, every day.</h1>
        </div>
        <div className="actions">
          <button onClick={() => runAction(() => analyzeDaily(), "Daily set analyzed.")} disabled={isPending}>
            <RefreshCw size={16} /> Analyze
          </button>
          <button onClick={() => runAction(() => sendDailyReminder(), "Reminder emitted to the active channel.")} disabled={isPending}>
            <Bell size={16} /> Remind
          </button>
        </div>
      </section>

      {error ? <div className="notice danger">{error}</div> : null}
      {message ? <div className="notice">{message}</div> : null}

      <section className="metrics" aria-label="Bookmark metrics">
        <Metric icon={<ClipboardList size={18} />} label="Unread" value={plan?.stats.unread ?? 0} />
        <Metric icon={<Check size={18} />} label="Done today" value={plan?.stats.completedToday ?? 0} />
        <Metric icon={<Flame size={18} />} label="Backlog" value={trendCopy || "..."} tone={plan?.stats.health === "growing" ? "hot" : "cool"} />
        <Metric icon={<Archive size={18} />} label="Discarded" value={plan?.stats.discarded ?? 0} />
      </section>

      <section className="workspace">
        <div className="review">
          <div className="sectionHead">
            <div>
              <p className="eyebrow">Today</p>
              <h2>{plan ? `${Math.min(plan.bookmarks.length, plan.goal)} of ${plan.goal} queued` : "Loading queue"}</h2>
            </div>
            <span className="pill">{plan?.stats.goalRemaining ?? 0} left</span>
          </div>
          {focused ? <BookmarkPanel bookmark={focused} onStatus={onStatus} primary /> : <EmptyState />}
          {remaining.length > 0 ? (
            <div className="queue">
              {remaining.map((bookmark) => (
                <BookmarkPanel key={bookmark.id} bookmark={bookmark} onStatus={onStatus} />
              ))}
            </div>
          ) : null}
        </div>

        <aside className="side">
          <div className="panel">
            <p className="eyebrow">Import</p>
            <textarea value={importText} onChange={(event) => setImportText(event.target.value)} spellCheck={false} />
            <button onClick={onImport} disabled={isPending}>
              <Upload size={16} /> Import JSON
            </button>
          </div>
          <div className="panel">
            <p className="eyebrow">Signal</p>
            <p className="signal">
              {plan?.stats.health === "growing"
                ? "You are bookmarking faster than you are clearing. Keep the daily decisions sharp."
                : "The backlog is under control if this pace holds."}
            </p>
          </div>
        </aside>
      </section>
    </main>
  );
}

function Metric({ icon, label, value, tone }: { icon: ReactNode; label: string; value: string | number; tone?: "hot" | "cool" }) {
  return (
    <div className={`metric ${tone || ""}`}>
      <div className="metricIcon">{icon}</div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function BookmarkPanel({
  bookmark,
  onStatus,
  primary = false
}: {
  bookmark: Bookmark;
  onStatus: (bookmark: Bookmark, status: Bookmark["status"]) => void;
  primary?: boolean;
}) {
  const analysis = bookmark.analysis;
  return (
    <article className={`bookmark ${primary ? "primary" : ""}`}>
      <div className="bookmarkText">
        <div className="bookmarkMeta">
          <span>{bookmark.author || new URL(bookmark.url).hostname}</span>
          <span>{analysis?.recommendation || "not analyzed"}</span>
        </div>
        <h3>{bookmark.title}</h3>
        {bookmark.excerpt ? <p>{bookmark.excerpt}</p> : null}
        {analysis ? (
          <div className="analysis">
            <span>{Math.round(analysis.relevanceScore * 100)} relevance</span>
            <span>{Math.round(analysis.confidence * 100)} confidence</span>
            <span>{analysis.reasoning}</span>
          </div>
        ) : null}
      </div>
      <div className="bookmarkActions">
        <a href={bookmark.url} target="_blank" rel="noreferrer" aria-label="Open bookmark">
          <ExternalLink size={18} />
        </a>
        <button onClick={() => onStatus(bookmark, "read")} aria-label="Mark read">
          <BookOpenCheck size={18} />
        </button>
        <button onClick={() => onStatus(bookmark, "discarded")} aria-label="Discard bookmark">
          <Trash2 size={18} />
        </button>
      </div>
    </article>
  );
}

function EmptyState() {
  return (
    <div className="empty">
      <ClipboardList size={30} />
      <h3>No unread bookmarks queued.</h3>
      <p>Import bookmarks or restore an item to build tomorrow's set.</p>
    </div>
  );
}
