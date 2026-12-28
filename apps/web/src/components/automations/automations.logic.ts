import type { ChittiAgent } from "@t3tools/contracts/chittiAgent";
import { type ScheduledTask, scheduledTaskThreadMode } from "@t3tools/contracts/scheduledTask";

/** Which days it runs: all, Monday to Friday, or one day with 0 for Sunday. */
export type AutomationDays = "every" | "weekdays" | "0" | "1" | "2" | "3" | "4" | "5" | "6";

/** Null for a mix of days, which only an agent or the full settings can choose. */
export function daysOf(weekdays: ReadonlyArray<number> | undefined): AutomationDays | null {
  const days = [...new Set(weekdays ?? [])].toSorted((one, other) => one - other);
  if (days.length === 0 || days.length === 7) return "every";
  if (days.join() === "1,2,3,4,5") return "weekdays";
  return days.length === 1 ? (String(days[0]) as AutomationDays) : null;
}

export function weekdaysOf(days: AutomationDays): ReadonlyArray<number> | undefined {
  if (days === "every") return undefined;
  return days === "weekdays" ? [1, 2, 3, 4, 5] : [Number(days)];
}

/** 0 is Sunday. */
export const weekdayLabel = (day: number, locale: string) =>
  // January 7, 2024 was a Sunday.
  new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    Date.UTC(2024, 0, 7 + day),
  );

/** The agent whose chat it writes to. Null for one that belongs to a thread or starts its own. */
export const agentOf = (task: ScheduledTask, agents: ReadonlyArray<ChittiAgent>) =>
  task.threadId === null
    ? null
    : (agents.find(({ threadId }) => threadId === task.threadId) ?? null);

/** Whether the short form on the Automations page can hold it. The rest open in Settings. */
export const fitsShortForm = (task: ScheduledTask, agent: ChittiAgent | null) =>
  agent !== null &&
  task.schedule.type === "fixed_time" &&
  scheduledTaskThreadMode(task) === "continue" &&
  task.gateScript === undefined;
