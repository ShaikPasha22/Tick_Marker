import { Types } from 'mongoose';
import { TripExpense, ITripExpense } from '../models/TripExpense';
import { TripParticipant } from '../models/TripParticipant';
import { TripCategory } from '../models/TripCategory';
import { Expense } from '../models/Expense';
import { ExpenseCategory } from '../models/ExpenseCategory';
import { createError } from '../middleware/errorHandler';
import { TripService, TripRole, presentParticipant } from './trip.service';
import type { CreateTripExpenseInput, UpdateTripExpenseInput } from '../validators/trip.validators';

type Id = string | Types.ObjectId;

/**
 * Expenses on a trip. Every member can add entries; each entry records who added
 * it (userId). People may edit or delete their own entries, and the owner may
 * edit or delete any. "Include in main finance" copies an entry into the
 * personal finance of the person who added it — never anyone else's.
 */
export class TripExpenseService {
  static async createExpense(userId: Id, tripId: Id, data: CreateTripExpenseInput) {
    const { trip } = await TripService.access(userId, tripId);
    const paidByType = await this.checkReferences(trip._id, data.categoryId, data.paidBy, userId);

    const expense = await TripExpense.create({ ...data, paidByType, userId, tripId: trip._id });
    if (expense.includeInMainFinance) await this.syncWithMainFinance(expense);
    return this.getOne(userId, trip._id, expense._id, 'member');
  }

  static async updateExpense(userId: Id, tripId: Id, expenseId: Id, data: UpdateTripExpenseInput) {
    const { trip, role } = await TripService.access(userId, tripId);
    const expense = await this.editable(userId, role, trip._id, expenseId);
    const isAuthor = String(expense.userId) === String(userId);

    const update: Record<string, unknown> = { ...data };
    // Only the person who added an entry decides whether it's in their own finance.
    if (!isAuthor) delete update.includeInMainFinance;
    if (data.categoryId || data.paidBy) {
      update.paidByType = await this.checkReferences(
        trip._id,
        data.categoryId ?? expense.categoryId,
        data.paidBy ?? expense.paidBy,
        expense.userId
      );
    }

    Object.assign(expense, update);
    await expense.save();
    await this.syncWithMainFinance(expense);
    return this.getOne(userId, trip._id, expense._id, role);
  }

  static async deleteExpense(userId: Id, tripId: Id, expenseId: Id) {
    const { trip, role } = await TripService.access(userId, tripId);
    const expense = await this.editable(userId, role, trip._id, expenseId);
    if (expense.mainFinanceTransactionId) {
      await Expense.findOneAndDelete({ _id: expense.mainFinanceTransactionId, userId: expense.userId });
    }
    await expense.deleteOne();
  }

  /** All entries on the trip, newest first, each with who added it and whether the viewer may edit it. */
  static async listExpenses(userId: Id, tripId: Id, filters: { categoryId?: string; paidBy?: string }) {
    const { trip, role } = await TripService.access(userId, tripId);
    const query: Record<string, unknown> = { tripId: trip._id };
    if (filters.categoryId) query.categoryId = filters.categoryId;
    if (filters.paidBy) query.paidBy = filters.paidBy;

    const expenses = await this.populated(TripExpense.find(query).sort({ date: -1, createdAt: -1 }));
    return expenses.map((e: any) => this.present(e, userId, role));
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────

  private static populated(query: any) {
    return query
      .populate('categoryId', 'name icon color')
      .populate({ path: 'paidBy', select: 'name avatar userId tripId', populate: { path: 'userId', select: 'name' } })
      .populate('userId', 'name')
      .lean();
  }

  private static async getOne(viewerId: Id, tripId: Id, expenseId: Id, role: TripRole) {
    const expense = await this.populated(TripExpense.findOne({ _id: expenseId, tripId }));
    return this.present(expense, viewerId, role);
  }

  /** The expense as the viewer sees it: "Paid by" and "Added by" relative to them. */
  private static present(e: any, viewerId: Id, role: TripRole) {
    const author = e.userId && typeof e.userId === 'object' ? e.userId : { _id: e.userId, name: 'Someone' };
    const isMine = String(author._id) === String(viewerId);
    return {
      ...e,
      userId: author._id,
      paidBy: presentParticipant(e.paidBy, viewerId),
      addedBy: { _id: author._id, name: author.name, isMe: isMine },
      canEdit: isMine || role === 'owner',
    };
  }

  /** The expense, if the viewer may change it (their own entry, or they own the trip). */
  private static async editable(userId: Id, role: TripRole, tripId: Id, expenseId: Id) {
    const expense = await TripExpense.findOne({ _id: expenseId, tripId });
    if (!expense) throw createError('Expense not found', 404);
    if (role !== 'owner' && String(expense.userId) !== String(userId)) {
      throw createError('You can only change entries you added', 403);
    }
    return expense;
  }

  /**
   * The category and the "Paid by" person must belong to this trip. Returns
   * paidByType from the author's point of view (did the author pay?).
   */
  private static async checkReferences(tripId: Id, categoryId: Id, paidBy: Id, authorId: Id) {
    const [category, payer] = await Promise.all([
      TripCategory.exists({ _id: categoryId, tripId }),
      TripParticipant.findOne({ _id: paidBy, tripId }).select('userId'),
    ]);
    if (!category) throw createError('Category not found on this trip', 400);
    if (!payer) throw createError('That person is not on this trip', 400);
    return payer.userId && String(payer.userId) === String(authorId) ? 'CURRENT_USER' : 'TRIP_PARTICIPANT';
  }

  /**
   * Keep the author's personal-finance copy in step with the trip entry: create
   * or update it while "include" is on, delete it when switched off.
   */
  private static async syncWithMainFinance(tripExpense: ITripExpense) {
    const ownerId = tripExpense.userId; // the copy always belongs to whoever added the entry

    if (!tripExpense.includeInMainFinance) {
      if (tripExpense.mainFinanceTransactionId) {
        await Expense.findOneAndDelete({ _id: tripExpense.mainFinanceTransactionId, userId: ownerId });
        tripExpense.mainFinanceTransactionId = undefined;
        await tripExpense.save();
      }
      return;
    }

    // Use the author's finance category with the same name, else Travel / Other.
    const tripCategory = await TripCategory.findById(tripExpense.categoryId).select('name');
    const match =
      (tripCategory && (await ExpenseCategory.findOne({ userId: ownerId, name: tripCategory.name, type: 'expense' }))) ||
      (await ExpenseCategory.findOne({ userId: ownerId, name: { $in: ['Travel', 'Other'] }, type: 'expense' }));

    const mainExpenseData = {
      userId: ownerId,
      amount: tripExpense.amount,
      date: tripExpense.date,
      time: tripExpense.time,
      categoryId: match ? match._id : new Types.ObjectId(),
      description: `[Trip] ${tripExpense.description || 'Trip Expense'}`,
      notes: tripExpense.notes,
      status: tripExpense.status === 'planned' ? 'pending' : 'confirmed',
    };

    const existing = tripExpense.mainFinanceTransactionId
      ? await Expense.findOneAndUpdate(
          { _id: tripExpense.mainFinanceTransactionId, userId: ownerId },
          { $set: mainExpenseData },
          { new: true }
        )
      : null;
    if (!existing) {
      const created = await Expense.create(mainExpenseData);
      tripExpense.mainFinanceTransactionId = created._id as Types.ObjectId;
      await tripExpense.save();
    }
  }
}
