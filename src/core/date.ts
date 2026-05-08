const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function nowIso(): string {
  return new Date().toISOString();
}

export function startOfDay(date = new Date()): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function daysAgo(days: number, from = new Date()): Date {
  return new Date(from.getTime() - days * MS_PER_DAY);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

export function isToday(iso: string, today = new Date()): boolean {
  const date = new Date(iso);
  return date >= startOfDay(today) && date < addDays(startOfDay(today), 1);
}

export function daysBetween(startIso: string, end = new Date()): number {
  return Math.max(0, Math.floor((end.getTime() - new Date(startIso).getTime()) / MS_PER_DAY));
}
