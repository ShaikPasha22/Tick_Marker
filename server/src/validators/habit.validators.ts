import { z } from 'zod';
import { objectId, optionalDate, queryBoolean } from '../utils/validate';

// ─── Habits ──────────────────────────────────────────────────────────────────

const schedule = z.object({
  frequency: z.enum(['daily', 'specific_days', 'x_per_week', 'x_per_month', 'every_x_days', 'monthly']),
  days: z.array(z.number().int().min(0).max(6)).optional(),
  timesPerWeek: z.number().int().min(1).max(7).optional(),
  timesPerMonth: z.number().int().min(1).max(31).optional(),
  everyXDays: z.number().int().min(1).optional(),
});

const reminder = z.object({
  enabled: z.boolean().optional(),
  times: z.array(z.string()).optional(),
  snoozeMins: z.number().min(0).optional(),
});

// The fields a client may set on a habit. userId, status and pausePeriods are
// managed by the server (status through archive / pause / resume).
const habitFields = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  description: z.string().optional(),
  category: z.string().optional(),
  icon: z.string().optional(),
  color: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  type: z.enum(['binary', 'quantity', 'count', 'duration', 'avoidance']),
  target: z.number().min(0).optional(),
  unit: z.string().optional(),
  schedule,
  reminder: reminder.optional(),
  startDate: optionalDate,
  endDate: optionalDate,
  goalId: objectId.nullable().optional(),
  showOnDashboard: z.boolean().optional(),
  isGoalTracker: z.boolean().optional(),
  order: z.number().int().optional(),
});

export const createHabitSchema = habitFields;
export const updateHabitSchema = habitFields.partial();

export const listHabitsQuery = z.object({
  status: z.enum(['active', 'paused', 'archived']).optional(),
  category: z.string().optional(),
  scope: z.enum(['dashboard', 'goal', 'all']).optional(),
  goalId: objectId.optional(),
});

export const deleteHabitQuery = z.object({
  permanent: queryBoolean,
  confirmLink: queryBoolean,
});

export const pauseHabitSchema = z
  .object({
    from: z.coerce.date(),
    to: z.coerce.date(),
    reason: z.string().optional(),
  })
  .refine((p) => p.to >= p.from, { message: '"to" must be on or after "from"', path: ['to'] });

export const reorderHabitsSchema = z.object({
  order: z.array(z.object({ id: objectId, order: z.number().int() })),
});

// ─── Completions ─────────────────────────────────────────────────────────────

const completionStatus = z.enum(['completed', 'partial', 'missed', 'skipped']);

export const listCompletionsQuery = z.object({
  habitId: objectId.optional(),
  date: z.coerce.date().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const dayViewQuery = z.object({
  date: z.coerce.date({ required_error: 'date query parameter required' }),
});

export const logCompletionSchema = z.object({
  habitId: objectId,
  date: z.coerce.date(),
  status: completionStatus,
  value: z.number().nullable().optional(),
  note: z.string().optional(),
});

export const updateCompletionSchema = z.object({
  status: completionStatus.optional(),
  value: z.number().nullable().optional(),
  note: z.string().optional(),
});

export type CreateHabitInput = z.infer<typeof createHabitSchema>;
export type UpdateHabitInput = z.infer<typeof updateHabitSchema>;
export type ListHabitsQuery = z.infer<typeof listHabitsQuery>;
export type PauseHabitInput = z.infer<typeof pauseHabitSchema>;
export type ListCompletionsQuery = z.infer<typeof listCompletionsQuery>;
export type LogCompletionInput = z.infer<typeof logCompletionSchema>;
export type UpdateCompletionInput = z.infer<typeof updateCompletionSchema>;
