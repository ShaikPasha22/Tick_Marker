import { Types } from 'mongoose';
import { Habit } from '../models/Habit';
import { HabitCompletion } from '../models/HabitCompletion';
import { Goal } from '../models/Goal';
import { createError } from '../middleware/errorHandler';
import { GoalService } from './goal.service';
import { isHabitScheduledOn, toUTCMidnight } from './scheduling.service';
import type {
  CreateHabitInput,
  UpdateHabitInput,
  ListHabitsQuery,
  PauseHabitInput,
  ListCompletionsQuery,
  LogCompletionInput,
  UpdateCompletionInput,
} from '../validators/habit.validators';

type Id = string | Types.ObjectId;

/**
 * Habits and their daily completions. Every query is scoped to the given user.
 * Completion dates are stored as UTC midnight of the user's local calendar date.
 */
export class HabitService {
  // ─── Habits ────────────────────────────────────────────────────────────────

  static async list(userId: Id, query: ListHabitsQuery) {
    const filter: Record<string, unknown> = { userId };
    if (query.status) filter.status = query.status;
    if (query.category) filter.category = query.category;

    if (query.scope === 'goal' && query.goalId) {
      filter.goalId = query.goalId;
    } else if (query.scope !== 'all') {
      // Default (dashboard) view hides goal-only trackers.
      filter.showOnDashboard = { $ne: false };
    }

    return Habit.find(filter).sort({ order: 1, createdAt: 1 });
  }

  static async get(userId: Id, habitId: Id) {
    const habit = await Habit.findOne({ _id: habitId, userId });
    if (!habit) throw createError('Habit not found', 404);
    return habit;
  }

  static async create(userId: Id, data: CreateHabitInput) {
    await this.assertOwnGoal(userId, data.goalId);
    if (data.goalId) await GoalService.keepManualProgress(data.goalId);
    return Habit.create({ ...data, userId });
  }

  static async update(userId: Id, habitId: Id, data: UpdateHabitInput) {
    await this.assertOwnGoal(userId, data.goalId);
    if (data.goalId && !(await Habit.exists({ _id: habitId, userId, goalId: data.goalId }))) {
      await GoalService.keepManualProgress(data.goalId); // newly linked to this goal
    }
    const habit = await Habit.findOneAndUpdate({ _id: habitId, userId }, data, {
      new: true,
      runValidators: true,
    });
    if (!habit) throw createError('Habit not found', 404);
    return habit;
  }

  /**
   * Archive a habit, or delete it with its history when `permanent` is set.
   * A habit linked to a goal needs `confirmLink`; without it nothing changes and
   * `needsConfirmation` is returned so the client can ask the user first.
   */
  static async remove(userId: Id, habitId: Id, opts: { permanent: boolean; confirmLink: boolean }) {
    const habit = await this.get(userId, habitId);
    if (habit.goalId && !opts.confirmLink) return { needsConfirmation: true };

    if (habit.goalId) {
      await Goal.updateOne({ _id: habit.goalId, userId }, { $pull: { trackerIds: habit._id } });
      // Clear the goal's primary tracker only if it is this habit.
      await Goal.updateOne({ _id: habit.goalId, userId, habitId: habit._id }, { $unset: { habitId: 1 } });
    }

    if (opts.permanent) {
      await Promise.all([
        Habit.deleteOne({ _id: habit._id, userId }),
        HabitCompletion.deleteMany({ habitId: habit._id, userId }),
      ]);
    } else {
      await Habit.updateOne({ _id: habit._id, userId }, { status: 'archived' });
    }

    if (habit.goalId) await GoalService.syncProgress(habit.goalId);
    return { needsConfirmation: false };
  }

  static async pause(userId: Id, habitId: Id, { from, to, reason }: PauseHabitInput) {
    const habit = await Habit.findOneAndUpdate(
      { _id: habitId, userId },
      { status: 'paused', $push: { pausePeriods: { from, to, reason } } },
      { new: true }
    );
    if (!habit) throw createError('Habit not found', 404);
    return habit;
  }

  static async resume(userId: Id, habitId: Id) {
    const habit = await Habit.findOneAndUpdate({ _id: habitId, userId }, { status: 'active' }, { new: true });
    if (!habit) throw createError('Habit not found', 404);
    return habit;
  }

  static async reorder(userId: Id, order: { id: string; order: number }[]) {
    if (order.length === 0) return;
    await Habit.bulkWrite(
      order.map(({ id, order: position }) => ({
        updateOne: { filter: { _id: new Types.ObjectId(id), userId }, update: { order: position } },
      }))
    );
  }

  // ─── Completions ───────────────────────────────────────────────────────────

  static async listCompletions(userId: Id, query: ListCompletionsQuery) {
    const filter: Record<string, unknown> = { userId };
    if (query.habitId) filter.habitId = query.habitId;

    if (query.date) {
      filter.date = toUTCMidnight(query.date);
    } else if (query.from || query.to) {
      filter.date = {
        ...(query.from && { $gte: toUTCMidnight(query.from) }),
        ...(query.to && { $lte: toUTCMidnight(query.to) }),
      };
    }

    return HabitCompletion.find(filter).sort({ date: -1 });
  }

  /** Every habit scheduled on a day, each paired with that day's completion (or null). */
  static async getDay(userId: Id, date: Date) {
    const day = toUTCMidnight(date);
    const [habits, completions] = await Promise.all([
      Habit.find({ userId, status: { $ne: 'archived' }, showOnDashboard: { $ne: false } }),
      HabitCompletion.find({ userId, date: day }).lean(),
    ]);

    const byHabit = new Map(completions.map((c) => [c.habitId.toString(), c]));
    const scheduled = habits.filter((h) => isHabitScheduledOn(h, day));

    return {
      habits: scheduled.map((habit) => ({ habit, completion: byHabit.get(habit._id.toString()) ?? null })),
      totalScheduled: scheduled.length,
    };
  }

  /** Record (or overwrite) a habit's result for one day. */
  static async logCompletion(userId: Id, { habitId, date, status, value, note }: LogCompletionInput) {
    const habit = await this.get(userId, habitId);

    const completion = await HabitCompletion.findOneAndUpdate(
      { habitId: habit._id, userId, date: toUTCMidnight(date) },
      { status, value, note, completedAt: status === 'completed' ? new Date() : undefined },
      { new: true, upsert: true, runValidators: true }
    );

    if (habit.goalId) await GoalService.syncProgress(habit.goalId);
    return { completion, habit };
  }

  static async updateCompletion(userId: Id, completionId: Id, data: UpdateCompletionInput) {
    const completion = await HabitCompletion.findOneAndUpdate(
      { _id: completionId, userId },
      { ...data, ...(data.status === 'completed' && { completedAt: new Date() }) },
      { new: true, runValidators: true }
    );
    if (!completion) throw createError('Completion record not found', 404);

    await this.syncGoalOf(userId, completion.habitId);
    return completion;
  }

  static async deleteCompletion(userId: Id, completionId: Id) {
    const completion = await HabitCompletion.findOneAndDelete({ _id: completionId, userId });
    if (!completion) throw createError('Completion record not found', 404);

    await this.syncGoalOf(userId, completion.habitId);
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────

  /** A habit may only link to a goal owned by the same user. */
  private static async assertOwnGoal(userId: Id, goalId?: string | null) {
    if (!goalId) return;
    const owns = await Goal.exists({ _id: goalId, userId });
    if (!owns) throw createError('Goal not found', 404);
  }

  /** Recalculate the progress of the goal a habit belongs to, if any. */
  private static async syncGoalOf(userId: Id, habitId: Id) {
    const habit = await Habit.findOne({ _id: habitId, userId }).select('goalId');
    if (habit?.goalId) await GoalService.syncProgress(habit.goalId);
  }
}
