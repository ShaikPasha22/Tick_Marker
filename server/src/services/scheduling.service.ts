import { formatInTimeZone } from 'date-fns-tz';
import { IHabit, IPausePeriod } from '../models/Habit';

/*
 * Day-level dates are stored as UTC midnight of the user's local calendar date
 * (e.g. "2026-12-10" → 2026-12-10T00:00:00Z), so every check below reads the
 * UTC fields and is independent of the server's own timezone.
 */

/** Normalize a date to UTC midnight. */
export function toUTCMidnight(date: Date): Date {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

/** Today's date for a user, as UTC midnight of their local calendar date. */
export function todayForTimezone(timezone = 'UTC'): Date {
  let day: string;
  try {
    day = formatInTimeZone(new Date(), timezone, 'yyyy-MM-dd');
  } catch {
    day = new Date().toISOString().slice(0, 10); // unknown timezone → UTC
  }
  return new Date(`${day}T00:00:00.000Z`);
}

/** Check if a date falls within any of the habit's pause periods. */
export function isInPausePeriod(date: Date, pausePeriods: IPausePeriod[]): boolean {
  const t = date.getTime();
  return pausePeriods.some((p) => p.from.getTime() <= t && t <= p.to.getTime());
}

/**
 * Whether a habit is scheduled on a day (a UTC-midnight date).
 * False before the habit's startDate or after its endDate.
 */
export function isHabitScheduledOn(habit: IHabit, day: Date): boolean {
  const habitStart = toUTCMidnight(habit.startDate);
  if (day < habitStart) return false;
  if (habit.endDate && day > toUTCMidnight(habit.endDate)) return false;

  const { frequency, days, everyXDays } = habit.schedule;

  switch (frequency) {
    case 'daily':
      return true;

    case 'specific_days':
      return (days ?? []).includes(day.getUTCDay()); // 0=Sun, 1=Mon…

    case 'every_x_days': {
      const diffDays = Math.round((day.getTime() - habitStart.getTime()) / 86_400_000);
      return diffDays >= 0 && diffDays % (everyXDays ?? 1) === 0;
    }

    case 'monthly': // same day of month as the start date
      return day.getUTCDate() === habitStart.getUTCDate();

    // Quota-based: every day is eligible; streak/analytics logic handles the quota.
    case 'x_per_week':
    case 'x_per_month':
      return true;

    default:
      return false;
  }
}
