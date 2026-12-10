import { asyncHandler } from '../utils/asyncHandler';
import { parse } from '../utils/validate';
import { HabitService } from '../services/habit.service';
import {
  listCompletionsQuery,
  dayViewQuery,
  logCompletionSchema,
  updateCompletionSchema,
} from '../validators/habit.validators';

// GET /api/completions?habitId&date | from&to
export const getCompletions = asyncHandler(async (req, res) => {
  const completions = await HabitService.listCompletions(req.userId!, parse(listCompletionsQuery, req.query));
  res.json({ completions });
});

// GET /api/completions/day?date — scheduled habits for a day with their completions
export const getDayView = asyncHandler(async (req, res) => {
  const { date } = parse(dayViewQuery, req.query);
  const day = await HabitService.getDay(req.userId!, date);
  res.json({ date: req.query.date, ...day });
});

// POST /api/completions — create or overwrite the result for a habit on a day
export const logCompletion = asyncHandler(async (req, res) => {
  const result = await HabitService.logCompletion(req.userId!, parse(logCompletionSchema, req.body));
  res.status(201).json(result);
});

// PATCH /api/completions/:id
export const updateCompletion = asyncHandler(async (req, res) => {
  const completion = await HabitService.updateCompletion(
    req.userId!,
    req.params.id,
    parse(updateCompletionSchema, req.body)
  );
  res.json({ completion });
});

// DELETE /api/completions/:id
export const deleteCompletion = asyncHandler(async (req, res) => {
  await HabitService.deleteCompletion(req.userId!, req.params.id);
  res.json({ message: 'Completion removed' });
});
