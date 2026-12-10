import { asyncHandler } from '../utils/asyncHandler';
import { parse } from '../utils/validate';
import { HabitService } from '../services/habit.service';
import {
  createHabitSchema,
  updateHabitSchema,
  listHabitsQuery,
  deleteHabitQuery,
  pauseHabitSchema,
  reorderHabitsSchema,
} from '../validators/habit.validators';

// GET /api/habits?status&category&scope=dashboard|goal|all&goalId
export const getHabits = asyncHandler(async (req, res) => {
  const habits = await HabitService.list(req.userId!, parse(listHabitsQuery, req.query));
  res.json({ habits });
});

// POST /api/habits
export const createHabit = asyncHandler(async (req, res) => {
  const habit = await HabitService.create(req.userId!, parse(createHabitSchema, req.body));
  res.status(201).json({ habit });
});

// GET /api/habits/:id
export const getHabit = asyncHandler(async (req, res) => {
  const habit = await HabitService.get(req.userId!, req.params.id);
  res.json({ habit });
});

// PATCH /api/habits/:id
export const updateHabit = asyncHandler(async (req, res) => {
  const habit = await HabitService.update(req.userId!, req.params.id, parse(updateHabitSchema, req.body));
  res.json({ habit });
});

// DELETE /api/habits/:id?permanent&confirmLink — archives unless permanent
export const deleteHabit = asyncHandler(async (req, res) => {
  const result = await HabitService.remove(req.userId!, req.params.id, parse(deleteHabitQuery, req.query));
  if (result.needsConfirmation) {
    // The client shows this message and retries with confirmLink=true.
    res.status(400).json({
      warning: true,
      message: 'This tracker is linked to a Goal. Deleting it will remove it from the Goal. Proceed?',
    });
    return;
  }
  res.json({ message: 'Habit removed successfully' });
});

// POST /api/habits/:id/pause
export const pauseHabit = asyncHandler(async (req, res) => {
  const habit = await HabitService.pause(req.userId!, req.params.id, parse(pauseHabitSchema, req.body));
  res.json({ habit });
});

// POST /api/habits/:id/resume
export const resumeHabit = asyncHandler(async (req, res) => {
  const habit = await HabitService.resume(req.userId!, req.params.id);
  res.json({ habit });
});

// PATCH /api/habits/reorder
export const reorderHabits = asyncHandler(async (req, res) => {
  const { order } = parse(reorderHabitsSchema, req.body);
  await HabitService.reorder(req.userId!, order);
  res.json({ message: 'Reordered' });
});
