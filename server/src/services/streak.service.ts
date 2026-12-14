import { Types } from 'mongoose';
import { IHabit } from '../models/Habit';
import { HabitCompletion } from '../models/HabitCompletion';
import { isHabitScheduledOn, isInPausePeriod, toUTCMidnight, todayForTimezone } from './scheduling.service';

export interface StreakResult {
  current: number;
  longest: number;
  lastCompletedDate?: Date;
}

const MAX_DAYS_BACK = 730; // streaks look back up to 2 years
const DAY_MS = 86_400_000;

/** date (YYYY-MM-DD) → completion status, for one habit. */
type CompletionMap = Map<string, string>;

/**
 * Current and longest streak for one habit.
 *
 * Rules:
 * - Walk backwards from today (in the user's timezone).
 * - A scheduled day counts if it is 'completed' or 'skipped'; 'partial', 'missed'
 *   or no record breaks the streak — except today, which isn't over yet.
 * - Paused and unscheduled days are ignored (they neither count nor break).
 */
export async function calculateStreak(habit: IHabit, timezone: string = 'UTC'): Promise<StreakResult> {
  return (await getStreaksForHabits([habit], timezone))[String(habit._id)];
}

/**
 * Streaks for many habits with ONE database query: only the last two years of
 * completions (all a streak can use), grouped per habit in memory.
 */
export async function getStreaksForHabits(habits: IHabit[], timezone: string): Promise<Record<string, StreakResult>> {
  const today = todayForTimezone(timezone);
  const byHabit = await loadCompletions(habits.map((h) => h._id as Types.ObjectId), today);
  const results: Record<string, StreakResult> = {};
  for (const habit of habits) {
    results[String(habit._id)] = computeStreak(habit, today, byHabit.get(String(habit._id)) ?? new Map());
  }
  return results;
}

async function loadCompletions(habitIds: Types.ObjectId[], today: Date): Promise<Map<string, CompletionMap>> {
  const byHabit = new Map<string, CompletionMap>();
  if (habitIds.length === 0) return byHabit;
  const since = new Date(today.getTime() - MAX_DAYS_BACK * DAY_MS);
  const rows = await HabitCompletion.find({ habitId: { $in: habitIds }, date: { $gte: since } })
    .select('habitId date status')
    .lean();
  for (const c of rows) {
    const key = String(c.habitId);
    if (!byHabit.has(key)) byHabit.set(key, new Map());
    byHabit.get(key)!.set(c.date.toISOString().slice(0, 10), c.status);
  }
  return byHabit;
}

function computeStreak(habit: IHabit, today: Date, completions: CompletionMap): StreakResult {
  let current = 0;
  let longest = 0;
  let running = 0;
  let broken = false;
  let lastCompletedDate: Date | undefined;
  const habitStart = toUTCMidnight(habit.startDate);

  for (let i = 0; i <= MAX_DAYS_BACK; i++) {
    const date = new Date(today.getTime() - i * DAY_MS); // UTC midnights, so plain arithmetic is exact
    if (date < habitStart) break;
    if (isInPausePeriod(date, habit.pausePeriods)) continue;
    if (!isHabitScheduledOn(habit, date)) continue;

    const status = completions.get(date.toISOString().slice(0, 10));
    if (status === 'completed' || status === 'skipped') {
      running++;
      if (!broken) {
        current = running;
        if (!lastCompletedDate && status === 'completed') lastCompletedDate = date;
      }
      longest = Math.max(longest, running);
    } else {
      if (i === 0) continue; // today isn't over yet: don't break the streak
      broken = true;
      running = 0;
    }
  }

  return { current, longest, lastCompletedDate };
}
