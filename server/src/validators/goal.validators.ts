import { z } from 'zod';
import { objectId, optionalDate, requiredNumber, optionalNumber } from '../utils/validate';
import { createHabitSchema } from './habit.validators';

// The fields a client may set on a goal. habitId and trackerIds are managed by
// the server through the tracker endpoints.
const goalFields = z.object({
  title: z.string().trim().min(1, 'Title is required'),
  description: z.string().optional(),
  targetValue: requiredNumber,
  currentValue: optionalNumber, // set by hand only for goals without trackers
  unit: z.string().trim().min(1, 'Unit is required'),
  startDate: optionalDate,
  deadline: optionalDate,
  category: z.string().optional(),
  status: z.enum(['active', 'completed', 'paused', 'abandoned']).optional(),
});

// createLinkedHabit: also create the goal's default daily check-in tracker.
const createLinkedHabit = z.boolean().optional();

export const createGoalSchema = goalFields.extend({ createLinkedHabit });
export const updateGoalSchema = goalFields.partial().extend({ createLinkedHabit });

// A tracker is a habit; goalId and isGoalTracker are set by the server.
export const createTrackerSchema = createHabitSchema.omit({ goalId: true, isGoalTracker: true });
export const linkTrackerSchema = z.object({ habitId: objectId });
export const trackerVisibilitySchema = z.object({ showOnDashboard: z.boolean() });

export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
export type CreateTrackerInput = z.infer<typeof createTrackerSchema>;
