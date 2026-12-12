import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";
import { planNudges } from "../domain/nudge-plan";
import {
  asRecord,
  type Preferences,
  type StoredRecord,
  type RecordStore,
} from "../domain/types";
import { localDay } from "../domain/life";
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});
export async function notificationPermission() {
  if (Platform.OS === "android")
    await Notifications.setNotificationChannelAsync("beme-gentle", {
      name: "Gentle check-ins",
      importance: AndroidImportance.DEFAULT,
      sound: null,
      vibrationPattern: [0, 80],
    });
  return (await Notifications.requestPermissionsAsync()).granted;
}
let tail: Promise<unknown> = Promise.resolve();
export function syncNudges(
  p: Preferences,
  records: StoredRecord[],
  store?: RecordStore,
): Promise<number> {
  const task = tail.then(async () => {
    const existing = await Notifications.getAllScheduledNotificationsAsync();
    const receipts = (await store?.get("notification-receipts"))?.data.dates as
      string[] | undefined;
    const usedDays = new Set(
      (receipts ?? [])
        .filter((d) => new Date(d) <= new Date())
        .map((d) => localDay(new Date(d))),
    );
    const plan = (
      (await Notifications.getPermissionsAsync()).granted
        ? planNudges(p, records)
        : []
    ).filter((n) => !usedDays.has(localDay(n.date)));
    const wanted = new Map(plan.map((n) => [n.id, n]));
    const have = new Set(existing.map((n) => n.identifier));
    for (const n of existing.filter((n) => n.identifier.startsWith("beme:"))) {
      const item = wanted.get(n.identifier);
      if (!item || n.content.data?.scheduledAt !== item.date.toISOString()) {
        await Notifications.cancelScheduledNotificationAsync(n.identifier);
        have.delete(n.identifier);
      }
    }
    for (const n of plan)
      if (!have.has(n.id))
        await Notifications.scheduleNotificationAsync({
          identifier: n.id,
          content: {
            title:
              n.kind === "review"
                ? "A moment to look back"
                : "A little check-in",
            body: "Got a moment for yourself?",
            sound: false,
            data: {
              route: n.kind === "review" ? "/story" : "/life",
              targetId: n.targetId ?? "",
              scheduledAt: n.date.toISOString(),
            },
            categoryIdentifier: "beme-check",
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: n.date,
            channelId: "beme-gentle",
          },
        });
    await Notifications.setNotificationCategoryAsync("beme-check", [
      {
        identifier: "open",
        buttonTitle: "Open BeMe",
        options: { opensAppToForeground: true },
      },
      {
        identifier: "later",
        buttonTitle: "Later",
        options: { opensAppToForeground: true },
      },
    ]);
    if (store) {
      const receipt = asRecord("notification-receipts", "Settings", "", {
        dates: [
          ...(receipts ?? [])
            .filter((d) => new Date(d) <= new Date())
            .slice(-60),
          ...plan.map((n) => n.date.toISOString()),
        ],
      });
      receipt.sharing = "local";
      await store.commit([receipt]);
    }
    return plan.length;
  });
  tail = task.catch(() => undefined);
  return task;
}
export { Notifications };
