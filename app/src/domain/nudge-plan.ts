import type { Preferences, StoredRecord } from "./types";
export interface PlannedNudge {
  id: string;
  date: Date;
  kind: string;
  targetId?: string;
}
export function quietAdjusted(date: Date, start: number, end: number): Date {
  const d = new Date(date),
    h = d.getHours();
  if (start === end) return d;
  const quiet = start < end ? h >= start && h < end : h >= start || h < end;
  if (quiet) {
    if (start > end && h >= start) d.setDate(d.getDate() + 1);
    d.setHours(end, 0, 0, 0);
  }
  return d;
}
export function planNudges(
  p: Preferences,
  records: StoredRecord[],
  now = new Date(),
): PlannedNudge[] {
  if (!p.nudges) return [];
  const items: PlannedNudge[] = [],
    occupied = new Set<string>();
  const add = (id: string, date: Date, kind: string, targetId?: string) => {
    const adjusted = quietAdjusted(date, p.quietStart ?? 22, p.quietEnd ?? 8);
    if (
      adjusted <= now ||
      (p.snoozeUntil && adjusted < new Date(p.snoozeUntil))
    )
      return;
    const day = `${adjusted.getFullYear()}-${adjusted.getMonth()}-${adjusted.getDate()}`;
    if (occupied.has(day)) return;
    occupied.add(day);
    items.push({ id, date: adjusted, kind, targetId });
  };
  for (const r of records
    .filter(
      (r) => r.kind === "Reminder" && r.current && r.data.state === "active",
    )
    .sort((a, b) => String(a.data.at).localeCompare(String(b.data.at)))) {
    if (typeof r.data.at === "string")
      add(`beme:reminder:${r.id}`, new Date(r.data.at), "reminder", r.id);
  }
  for (let day = 0; day < 14; day++) {
    const date = new Date(now);
    date.setDate(date.getDate() + day);
    date.setHours(p.nudgeHour ?? 20, 30, 0, 0);
    const active = records.filter(
      (r) => r.current && r.data.state === "active",
    );
    const review =
      p.nudgeReviews && (date.getDay() === 0 || date.getDate() === 1);
    const target =
      active.find((r) => p.nudgeGoals && r.kind === "Goal") ??
      active.find((r) => p.nudgeHabits && r.kind === "Habit");
    if (review || target)
      add(
        `beme:check:${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`,
        date,
        review ? "review" : "checkin",
        target?.id,
      );
  }
  return items.sort((a, b) => +a.date - +b.date).slice(0, 30);
}
