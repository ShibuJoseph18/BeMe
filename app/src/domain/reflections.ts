import type { Preferences, Reflection } from "./types";
export function reflectionDue(prefs: Preferences, now: number): boolean {
  if (!prefs.reflections || !prefs.approvedContext) return false;
  if (prefs.lessOftenUntil && Date.parse(prefs.lessOftenUntil) > now)
    return false;
  return (
    !prefs.lastCheckedAt ||
    now - Date.parse(prefs.lastCheckedAt) >= prefs.reflectionDays * 86400000
  );
}
export function canShowReflection(
  r: Reflection,
  prefs: Preferences,
  now: number,
): boolean {
  return (
    prefs.reflections &&
    ["ready", "shown", "opened"].includes(r.data.state) &&
    Date.parse(r.data.expiresAt) > now &&
    (r.data.state !== "ready" ||
      !prefs.lastShownAt ||
      now - Date.parse(prefs.lastShownAt) >= 86400000) &&
    (!prefs.lessOftenUntil || Date.parse(prefs.lessOftenUntil) <= now)
  );
}
