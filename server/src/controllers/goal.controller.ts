import { asyncHandler } from '../utils/asyncHandler';
import { parse } from '../utils/validate';
import { GoalService } from '../services/goal.service';
import {
  createGoalSchema,
  updateGoalSchema,
  createTrackerSchema,
  linkTrackerSchema,
  trackerVisibilitySchema,
} from '../validators/goal.validators';

// GET /api/goals
export const getGoals = asyncHandler(async (req, res) => {
  const goals = await GoalService.list(req.userId!);
  res.json({ goals });
});

// POST /api/goals
export const createGoal = asyncHandler(async (req, res) => {
  const goal = await GoalService.create(req.userId!, parse(createGoalSchema, req.body));
  res.status(201).json({ goal });
});

// PATCH /api/goals/:id
export const updateGoal = asyncHandler(async (req, res) => {
  const goal = await GoalService.update(req.userId!, req.params.id, parse(updateGoalSchema, req.body));
  res.json({ goal });
});

// DELETE /api/goals/:id — its trackers stay as regular habits
export const deleteGoal = asyncHandler(async (req, res) => {
  await GoalService.remove(req.userId!, req.params.id);
  res.json({ message: 'Goal deleted' });
});

// POST /api/goals/:id/trackers — create a new habit as a tracker of this goal
export const createGoalTracker = asyncHandler(async (req, res) => {
  const result = await GoalService.createTracker(req.userId!, req.params.id, parse(createTrackerSchema, req.body));
  res.status(201).json(result);
});

// POST /api/goals/:id/trackers/link — link an existing habit
export const linkExistingTracker = asyncHandler(async (req, res) => {
  const { habitId } = parse(linkTrackerSchema, req.body);
  const result = await GoalService.linkTracker(req.userId!, req.params.id, habitId);
  res.json(result);
});

// DELETE /api/goals/:id/trackers/:habitId — unlink (the habit is kept)
export const unlinkGoalTracker = asyncHandler(async (req, res) => {
  const goal = await GoalService.unlinkTracker(req.userId!, req.params.id, req.params.habitId);
  res.json({ goal, message: 'Tracker unlinked from goal successfully' });
});

// PATCH /api/goals/:id/trackers/:habitId/dashboard
export const toggleTrackerDashboardVisibility = asyncHandler(async (req, res) => {
  const { showOnDashboard } = parse(trackerVisibilitySchema, req.body);
  const habit = await GoalService.setTrackerVisibility(req.userId!, req.params.id, req.params.habitId, showOnDashboard);
  res.json({ habit });
});
