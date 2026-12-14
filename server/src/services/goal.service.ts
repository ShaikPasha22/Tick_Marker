import { Types } from 'mongoose';
import { Goal, IGoal } from '../models/Goal';
import { Habit } from '../models/Habit';
import { HabitCompletion } from '../models/HabitCompletion';
import { createError } from '../middleware/errorHandler';
import type { CreateGoalInput, UpdateGoalInput, CreateTrackerInput } from '../validators/goal.validators';

type Id = string | Types.ObjectId;

/**
 * Goals and their trackers. A tracker is an ordinary habit whose goalId points
 * at the goal; the goal lists them in trackerIds, and habitId is the default
 * daily check-in tracker. Goals with trackers get their progress from the
 * trackers' completions; goals without trackers are updated by hand.
 */
export class GoalService {
  // ─── Goals ─────────────────────────────────────────────────────────────────

  static async list(userId: Id) {
    const goals = await Goal.find({ userId }).sort({ createdAt: -1 });
    // Older goals may only have habitId; report it as a tracker too (in the
    // response only — reads never write).
    for (const goal of goals) {
      if (goal.habitId && !goal.trackerIds.some((id) => id.equals(goal.habitId!))) {
        goal.trackerIds.push(goal.habitId);
      }
    }
    return goals;
  }

  static async get(userId: Id, goalId: Id) {
    const goal = await Goal.findOne({ _id: goalId, userId });
    if (!goal) throw createError('Goal not found', 404);
    return goal;
  }

  static async create(userId: Id, { createLinkedHabit, ...data }: CreateGoalInput) {
    const goal = await Goal.create({ ...data, userId });
    if (createLinkedHabit) await this.addDefaultTracker(goal);
    return goal;
  }

  static async update(userId: Id, goalId: Id, { createLinkedHabit, ...data }: UpdateGoalInput) {
    const goal = await this.get(userId, goalId);
    Object.assign(goal, data);
    await goal.save();

    if (createLinkedHabit && !goal.habitId) await this.addDefaultTracker(goal);

    // A new target can change whether a tracked goal counts as completed.
    await this.syncProgress(goal._id);
    return this.get(userId, goal._id);
  }

  /** Delete a goal. Its trackers stay as regular habits, unlinked from it. */
  static async remove(userId: Id, goalId: Id) {
    const goal = await Goal.findOneAndDelete({ _id: goalId, userId });
    if (!goal) throw createError('Goal not found', 404);
    await Habit.updateMany({ userId, goalId: goal._id }, { $unset: { goalId: 1 } });
  }

  // ─── Trackers ──────────────────────────────────────────────────────────────

  static async createTracker(userId: Id, goalId: Id, data: CreateTrackerInput) {
    const goal = await this.get(userId, goalId);
    await this.keepManualProgress(goal._id);
    const habit = await Habit.create({ ...data, userId, goalId: goal._id, isGoalTracker: true });
    const updatedGoal = await Goal.findOneAndUpdate(
      { _id: goal._id, userId },
      { $addToSet: { trackerIds: habit._id } },
      { new: true }
    );
    return { habit, goal: updatedGoal };
  }

  /** Link one of the user's existing habits to a goal, moving it off any previous goal. */
  static async linkTracker(userId: Id, goalId: Id, habitId: Id) {
    const goal = await this.get(userId, goalId);
    const habit = await Habit.findOne({ _id: habitId, userId });
    if (!habit) throw createError('Habit not found', 404);

    const previousGoalId = habit.goalId;
    if (!previousGoalId?.equals(goal._id)) await this.keepManualProgress(goal._id);
    habit.goalId = goal._id as Types.ObjectId;
    await habit.save();
    await Goal.updateOne({ _id: goal._id, userId }, { $addToSet: { trackerIds: habit._id } });

    // Detach (and recalculate) the old goal only after the habit points elsewhere.
    if (previousGoalId && !previousGoalId.equals(goal._id)) {
      await this.detachFromGoal(userId, previousGoalId, habit._id);
    }

    await this.syncProgress(goal._id);
    return { habit, goal: await this.get(userId, goal._id) };
  }

  /** Unlink a tracker from a goal. The habit stays as a regular habit. */
  static async unlinkTracker(userId: Id, goalId: Id, habitId: Id) {
    const goal = await this.get(userId, goalId);
    await Habit.updateOne({ _id: habitId, userId, goalId: goal._id }, { $unset: { goalId: 1 } }); // before detach, so the recalculation excludes it
    await this.detachFromGoal(userId, goal._id, habitId);
    return this.get(userId, goal._id);
  }

  static async setTrackerVisibility(userId: Id, goalId: Id, habitId: Id, showOnDashboard: boolean) {
    await this.get(userId, goalId);
    const habit = await Habit.findOneAndUpdate({ _id: habitId, userId }, { showOnDashboard }, { new: true });
    if (!habit) throw createError('Habit not found', 404);
    return habit;
  }

  // ─── Progress ──────────────────────────────────────────────────────────────

  /**
   * Recalculate a goal's progress from its trackers' completions and mark it
   * completed (or active again) against its target. Goals without active
   * trackers keep their hand-entered progress. Never throws: a failed sync must
   * not fail the check-in that triggered it.
   */
  static async syncProgress(goalId: Id): Promise<void> {
    try {
      const goal = await Goal.findById(goalId);
      if (!goal) return;

      // Only the goal owner's habits count, so a habit pointing at someone
      // else's goal can't move its progress.
      const habitIds = await Habit.find({ goalId: goal._id, userId: goal.userId, status: { $ne: 'archived' } }).distinct('_id');
      if (habitIds.length === 0) return;

      const completions = await HabitCompletion.find({
        habitId: { $in: habitIds },
        userId: goal.userId,
        status: { $in: ['completed', 'partial'] },
      }).select('value status');

      // A completion counts its value when it has one, otherwise 1 if completed —
      // on top of any progress entered by hand before the trackers existed.
      goal.currentValue = (goal.baseValue ?? 0) + completions.reduce(
        (sum, c) => sum + (c.value ?? (c.status === 'completed' ? 1 : 0)),
        0
      );

      if (goal.currentValue >= goal.targetValue) goal.status = 'completed';
      else if (goal.status === 'completed') goal.status = 'active';

      await goal.save();
    } catch (err) {
      console.error('⚠️  Failed to sync goal progress:', err);
    }
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────

  /**
   * Call before a goal gets a tracker. If it has none yet, its progress so far
   * was entered by hand: keep it as the starting amount, so tracked progress
   * adds to it instead of starting again from zero.
   */
  static async keepManualProgress(goalId: Id) {
    const goal = await Goal.findById(goalId);
    if (!goal) return;
    const hasTrackers = await Habit.exists({ goalId: goal._id, userId: goal.userId, status: { $ne: 'archived' } });
    if (!hasTrackers) await Goal.updateOne({ _id: goal._id }, { $set: { baseValue: goal.currentValue } });
  }

  /** Create the goal's default daily check-in tracker and make it the goal's habitId. */
  private static async addDefaultTracker(goal: IGoal) {
    await this.keepManualProgress(goal._id);
    goal.baseValue = (await Goal.findById(goal._id).select('baseValue'))?.baseValue ?? goal.baseValue;
    const habit = await Habit.create({
      userId: goal.userId,
      name: `Goal: ${goal.title}`,
      category: goal.category || 'Other',
      type: 'binary',
      goalId: goal._id,
      schedule: { frequency: 'daily' },
      icon: '🎯',
      color: '#6366f1',
      priority: 'medium',
      showOnDashboard: true,
      isGoalTracker: true,
    });
    goal.habitId = habit._id as Types.ObjectId;
    if (!goal.trackerIds.some((id) => id.equals(habit._id as Types.ObjectId))) {
      goal.trackerIds.push(habit._id as Types.ObjectId);
    }
    await goal.save();
  }

  /** Remove a habit from a goal's tracker lists and recalculate that goal. */
  private static async detachFromGoal(userId: Id, goalId: Id, habitId: Id) {
    await Goal.updateOne({ _id: goalId, userId }, { $pull: { trackerIds: habitId } });
    await Goal.updateOne({ _id: goalId, userId, habitId }, { $unset: { habitId: 1 } });
    await this.syncProgress(goalId);
  }
}
