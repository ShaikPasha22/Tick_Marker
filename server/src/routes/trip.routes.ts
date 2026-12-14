import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import * as trip from '../controllers/trip.controller';

const router = Router();

router.use(authenticate);

// Joining (fixed paths first, so they aren't read as a :tripId)
router.get('/invites', trip.myInvites);
router.post('/invites/:inviteId/accept', trip.acceptInvite);
router.post('/invites/:inviteId/decline', trip.declineInvite);
router.get('/join/:code', trip.previewJoinLink);
router.post('/join/:code', trip.joinByLink);

// Trips — any member can read; only the owner can change or delete
router.get('/', trip.listTrips);
router.post('/', trip.createTrip);
router.get('/:tripId', trip.getTrip);
router.patch('/:tripId', trip.updateTrip);
router.delete('/:tripId', trip.deleteTrip);
router.get('/:tripId/dashboard', trip.getDashboard);

// Sharing
router.get('/:tripId/members', trip.listMembers);
router.delete('/:tripId/members/me', trip.leaveTrip);
router.delete('/:tripId/members/:userId', trip.removeMember);
router.post('/:tripId/invite-link', trip.resetInviteLink);
router.delete('/:tripId/invite-link', trip.disableInviteLink);
router.post('/:tripId/invites', trip.inviteByEmail);
router.delete('/:tripId/invites/:inviteId', trip.cancelInvite);

// Contributions to the pooled budget — anyone adds; people change their own, the owner any
router.post('/:tripId/contributions', trip.addContribution);
router.patch('/:tripId/contributions/:contributionId', trip.updateContribution);
router.delete('/:tripId/contributions/:contributionId', trip.deleteContribution);

// People and categories — any member can add
router.get('/:tripId/participants', trip.listParticipants);
router.post('/:tripId/participants', trip.addParticipant);
router.get('/:tripId/categories', trip.listCategories);
router.post('/:tripId/categories', trip.addCategory);

// Expenses — anyone adds; people change their own entries, the owner any
router.get('/:tripId/expenses', trip.listExpenses);
router.post('/:tripId/expenses', trip.createExpense);
router.patch('/:tripId/expenses/:expenseId', trip.updateExpense);
router.delete('/:tripId/expenses/:expenseId', trip.deleteExpense);

export default router;
