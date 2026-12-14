import { asyncHandler } from '../utils/asyncHandler';
import { parse } from '../utils/validate';
import { TripService } from '../services/trip.service';
import { TripExpenseService } from '../services/trip-expense.service';
import { TripAnalyticsService } from '../services/trip-analytics.service';
import { TripCollabService } from '../services/trip-collab.service';
import {
  createTripSchema,
  updateTripSchema,
  listTripsQuery,
  participantSchema,
  tripCategorySchema,
  createTripExpenseSchema,
  updateTripExpenseSchema,
  listTripExpensesQuery,
  emailInviteSchema,
  joinTripSchema,
  contributionSchema,
  updateContributionSchema,
} from '../validators/trip.validators';

// ─── Trips ───────────────────────────────────────────────────────────────────

// GET /api/trips?scope=mine|shared&status
export const listTrips = asyncHandler(async (req, res) => {
  const { scope, status } = parse(listTripsQuery, req.query);
  res.json({ trips: await TripService.listTrips(req.userId!, scope, status) });
});

export const createTrip = asyncHandler(async (req, res) => {
  const trip = await TripService.createTrip(req.userId!, parse(createTripSchema, req.body));
  res.status(201).json({ trip });
});

export const getTrip = asyncHandler(async (req, res) => {
  res.json({ trip: await TripService.getTrip(req.userId!, req.params.tripId) });
});

export const updateTrip = asyncHandler(async (req, res) => {
  const trip = await TripService.updateTrip(req.userId!, req.params.tripId, parse(updateTripSchema, req.body));
  res.json({ trip });
});

export const deleteTrip = asyncHandler(async (req, res) => {
  await TripService.deleteTrip(req.userId!, req.params.tripId);
  res.json({ message: 'Trip deleted' });
});

export const getDashboard = asyncHandler(async (req, res) => {
  res.json(await TripAnalyticsService.getDashboard(req.userId!, req.params.tripId));
});

// ─── Contributions (the pooled budget) ───────────────────────────────────────

export const addContribution = asyncHandler(async (req, res) => {
  const trip = await TripService.addContribution(req.userId!, req.params.tripId, parse(contributionSchema, req.body));
  res.status(201).json({ trip });
});

export const updateContribution = asyncHandler(async (req, res) => {
  const data = parse(updateContributionSchema, req.body);
  res.json({ trip: await TripService.updateContribution(req.userId!, req.params.tripId, req.params.contributionId, data) });
});

export const deleteContribution = asyncHandler(async (req, res) => {
  res.json({ trip: await TripService.deleteContribution(req.userId!, req.params.tripId, req.params.contributionId) });
});

// ─── People and categories ───────────────────────────────────────────────────

export const listParticipants = asyncHandler(async (req, res) => {
  res.json({ participants: await TripService.listParticipants(req.userId!, req.params.tripId) });
});

export const addParticipant = asyncHandler(async (req, res) => {
  const { name, avatar } = parse(participantSchema, req.body);
  const participant = await TripService.addParticipant(req.userId!, req.params.tripId, name, avatar);
  res.status(201).json({ participant });
});

export const listCategories = asyncHandler(async (req, res) => {
  res.json({ categories: await TripService.listCategories(req.userId!, req.params.tripId) });
});

export const addCategory = asyncHandler(async (req, res) => {
  const category = await TripService.addCategory(req.userId!, req.params.tripId, parse(tripCategorySchema, req.body));
  res.status(201).json({ category });
});

// ─── Expenses ────────────────────────────────────────────────────────────────

export const listExpenses = asyncHandler(async (req, res) => {
  const filters = parse(listTripExpensesQuery, req.query);
  res.json({ expenses: await TripExpenseService.listExpenses(req.userId!, req.params.tripId, filters) });
});

export const createExpense = asyncHandler(async (req, res) => {
  const data = parse(createTripExpenseSchema, req.body);
  const expense = await TripExpenseService.createExpense(req.userId!, req.params.tripId, data);
  res.status(201).json({ expense });
});

export const updateExpense = asyncHandler(async (req, res) => {
  const data = parse(updateTripExpenseSchema, req.body);
  const expense = await TripExpenseService.updateExpense(req.userId!, req.params.tripId, req.params.expenseId, data);
  res.json({ expense });
});

export const deleteExpense = asyncHandler(async (req, res) => {
  await TripExpenseService.deleteExpense(req.userId!, req.params.tripId, req.params.expenseId);
  res.json({ message: 'Expense deleted' });
});

// ─── Sharing ─────────────────────────────────────────────────────────────────

export const listMembers = asyncHandler(async (req, res) => {
  res.json(await TripCollabService.listMembers(req.userId!, req.params.tripId));
});

export const removeMember = asyncHandler(async (req, res) => {
  await TripCollabService.removeMember(req.userId!, req.params.tripId, req.params.userId);
  res.json({ message: 'Member removed' });
});

export const leaveTrip = asyncHandler(async (req, res) => {
  await TripCollabService.leave(req.userId!, req.params.tripId);
  res.json({ message: 'You left the trip' });
});

export const resetInviteLink = asyncHandler(async (req, res) => {
  res.json(await TripCollabService.resetLink(req.userId!, req.params.tripId));
});

export const disableInviteLink = asyncHandler(async (req, res) => {
  await TripCollabService.disableLink(req.userId!, req.params.tripId);
  res.json({ message: 'Invite link turned off' });
});

export const inviteByEmail = asyncHandler(async (req, res) => {
  const { email } = parse(emailInviteSchema, req.body);
  res.json(await TripCollabService.inviteByEmail(req.userId!, req.params.tripId, email));
});

export const cancelInvite = asyncHandler(async (req, res) => {
  await TripCollabService.cancelInvite(req.userId!, req.params.tripId, req.params.inviteId);
  res.json({ message: 'Invite cancelled' });
});

// ─── Joining ─────────────────────────────────────────────────────────────────

export const myInvites = asyncHandler(async (req, res) => {
  res.json({ invites: await TripCollabService.myInvites(req.userId!) });
});

export const acceptInvite = asyncHandler(async (req, res) => {
  const { participantId } = parse(joinTripSchema, req.body);
  res.json(await TripCollabService.acceptInvite(req.userId!, req.params.inviteId, participantId));
});

export const declineInvite = asyncHandler(async (req, res) => {
  await TripCollabService.declineInvite(req.userId!, req.params.inviteId);
  res.json({ message: 'Invite declined' });
});

export const previewJoinLink = asyncHandler(async (req, res) => {
  res.json(await TripCollabService.previewLink(req.userId!, req.params.code));
});

export const joinByLink = asyncHandler(async (req, res) => {
  const { participantId } = parse(joinTripSchema, req.body);
  res.json(await TripCollabService.joinByLink(req.userId!, req.params.code, participantId));
});
