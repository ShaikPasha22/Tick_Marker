import { TripExpense } from '../models/TripExpense';
import { TripParticipant } from '../models/TripParticipant';
import { TripService, presentParticipant } from './trip.service';

export class TripAnalyticsService {
  static async getDashboard(userId: string, tripId: string) {
    // Every member's entries count; "paid by me" is relative to whoever is looking.
    const { trip } = await TripService.access(userId, tripId);
    const expenses = await TripExpense.find({ tripId: trip._id, status: 'confirmed' })
      .populate('categoryId', 'name icon color')
      .populate({ path: 'paidBy', select: 'name userId', populate: { path: 'userId', select: 'name' } })
      .lean();

    let totalSpent = 0;
    let paidByMe = 0;
    let paidByOthers = 0;

    const categorySpending: Record<string, { name: string; color: string; icon: string; amount: number }> = {};
    const participantSpending: Record<string, { name: string; amount: number; isMe: boolean }> = {};

    expenses.forEach((expense) => {
      totalSpent += expense.amount;

      // Participant breakdown
      const participant = presentParticipant(expense.paidBy, userId);
      if (participant) {
        if (participant.isMe) {
          paidByMe += expense.amount;
        } else {
          paidByOthers += expense.amount;
        }

        const pId = participant._id.toString();
        if (!participantSpending[pId]) {
          participantSpending[pId] = { name: participant.name, amount: 0, isMe: participant.isMe };
        }
        participantSpending[pId].amount += expense.amount;
      }

      // Category breakdown
      const category = expense.categoryId as any;
      if (category) {
        const cId = category._id.toString();
        if (!categorySpending[cId]) {
          categorySpending[cId] = { name: category.name, color: category.color, icon: category.icon, amount: 0 };
        }
        categorySpending[cId].amount += expense.amount;
      }
    });

    const categories = Object.values(categorySpending).sort((a, b) => b.amount - a.amount);
    const participants = Object.values(participantSpending).sort((a, b) => b.amount - a.amount);

    const now = new Date();
    const startDate = new Date(trip.startDate);
    const endDate = new Date(trip.endDate);
    
    // Days logic
    const totalDays = Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)));
    
    let daysElapsed = 0;
    if (now >= startDate) {
      if (now > endDate) {
        daysElapsed = totalDays;
      } else {
        daysElapsed = Math.ceil((now.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
      }
    }

    const daysRemaining = Math.max(0, totalDays - daysElapsed);
    
    const remainingBudget = trip.budget - totalSpent;
    const budgetUsedPercentage = trip.budget > 0 ? (totalSpent / trip.budget) * 100 : 0;
    
    const averageDaily = daysElapsed > 0 ? totalSpent / daysElapsed : 0;
    const suggestedDaily = daysRemaining > 0 ? remainingBudget / daysRemaining : remainingBudget;
    
    const projectedFinalCost = totalSpent + (averageDaily * daysRemaining);

    // Per person: money put into the pool vs money paid for trip expenses.
    const people = (await TripParticipant.find({ tripId: trip._id }).populate('userId', 'name').lean())
      .map((p) => {
        const id = String(p._id);
        const view = presentParticipant(p, userId);
        const contributed = trip.contributions.filter((c) => String(c.participantId) === id).reduce((s, c) => s + c.amount, 0);
        const paid = expenses.filter((e: any) => String(e.paidBy?._id ?? e.paidBy) === id).reduce((s, e) => s + e.amount, 0);
        return { participantId: id, name: view.name, isMe: view.isMe, contributed, paid };
      })
      .filter((p) => p.contributed > 0 || p.paid > 0)
      .sort((a, b) => b.contributed - a.contributed || b.paid - a.paid);
    const totalContributed = trip.contributions.reduce((s, c) => s + c.amount, 0);

    return {
      trip: {
        name: trip.name,
        destination: trip.destination,
        budget: trip.budget,
        currency: trip.currency,
        startDate: trip.startDate,
        endDate: trip.endDate,
        status: trip.status,
      },
      summary: {
        totalSpent,
        remainingBudget,
        budgetUsedPercentage,
        paidByMe,
        paidByOthers,
        totalContributed,
        contributionCount: trip.contributions.length,
      },
      metrics: {
        totalDays,
        daysElapsed,
        daysRemaining,
        averageDaily,
        suggestedDaily,
        projectedFinalCost,
      },
      categories,
      participants,
      people,
    };
  }
}
