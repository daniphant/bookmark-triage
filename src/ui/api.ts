import type { Bookmark, DailyPlan, ImportBookmarkInput, ReminderPayload } from "../shared/types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...init?.headers
    }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(body.error || response.statusText);
  }
  return response.json() as Promise<T>;
}

export function fetchPlan(): Promise<DailyPlan> {
  return request<DailyPlan>("/api/dashboard");
}

export function importBookmarks(input: ImportBookmarkInput[]): Promise<{ imported: number; skipped: number; bookmarks: Bookmark[] }> {
  return request("/api/import", { method: "POST", body: JSON.stringify(input) });
}

export function setBookmarkStatus(id: string, status: Bookmark["status"]): Promise<Bookmark> {
  return request(`/api/bookmarks/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
}

export function analyzeDaily(): Promise<{ analyzed: number; plan: DailyPlan }> {
  return request("/api/analyze/daily", { method: "POST" });
}

export function sendDailyReminder(): Promise<ReminderPayload> {
  return request("/api/reminders/daily", { method: "POST" });
}
