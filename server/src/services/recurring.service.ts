import { Types } from 'mongoose';
import { RecurringTransaction, IRecurringTransaction, RecurringFrequency } from '../models/RecurringTransaction';
import { ExpenseCategory } from '../models/ExpenseCategory';
import { PaymentMethod } from '../models/PaymentMethod';
import { ExpenseService } from './expense.service';
import { IncomeService } from './income.service';
import { toUTCDayStart } from './financialAnalytics.service';
import { createError } from '../middleware/errorHandler';
import { assertOwned } from '../utils/ownership';
import type { CreateRecurringInput, UpdateRecurringInput } from '../validators/finance.validators';

type Id = string | Types.ObjectId;

/**
 * Next due date after `current`. Monthly/yearly bills keep the day of month they
 * started on (`anchorDay`), clamped to short months: a bill started on the 31st is
 * due 28/29 Feb and back on the 31st in March. Dates are UTC calendar days, like
 * every other transaction date.
 */
export function nextDueDate(current: Date, frequency: RecurringFrequency, anchorDay: number): Date {
  const y = current.getUTCFullYear();
  const m = current.getUTCMonth();
  const d = current.getUTCDate();
  const clamped = (year: number, month: number) =>
    new Date(Date.UTC(year, month, Math.min(anchorDay, new Date(Date.UTC(year, month + 1, 0)).getUTCDate())));

  switch (frequency) {
    case 'daily': return new Date(Date.UTC(y, m, d + 1));
    case 'weekly': return new Date(Date.UTC(y, m, d + 7));
    case 'monthly': return clamped(y, m + 1);
    case 'yearly': return clamped(y + 1, m);
  }
}

const populated = (query: any) => query.populate('categoryId', 'name icon color').populate('paymentMethodId', 'name icon');

/** Recurring bills and income: record ("pay") or skip each occurrence in turn. */
export class RecurringService {
  static async list(userId: Id) {
    return populated(RecurringTransaction.find({ userId }).sort({ isActive: -1, nextDueDate: 1 })).lean();
  }

  static async create(userId: Id, data: CreateRecurringInput) {
    await this.checkReferences(userId, data.type, data.categoryId, data.paymentMethodId);
    const startDate = toUTCDayStart(data.startDate);
    const created = await RecurringTransaction.create({
      ...data,
      userId,
      startDate,
      nextDueDate: data.nextDueDate ? toUTCDayStart(data.nextDueDate) : startDate, // first occurrence is the start date
    });
    return populated(RecurringTransaction.findById(created._id)).lean();
  }

  static async update(userId: Id, id: Id, data: UpdateRecurringInput) {
    const recurring = await this.get(userId, id);
    await this.checkReferences(userId, data.type ?? recurring.type, data.categoryId, data.paymentMethodId);
    recurring.set({
      ...data,
      ...(data.startDate && { startDate: toUTCDayStart(data.startDate) }),
      ...(data.nextDueDate && { nextDueDate: toUTCDayStart(data.nextDueDate) }),
    });
    await recurring.save();
    return populated(RecurringTransaction.findById(recurring._id)).lean();
  }

  /** Transactions already recorded from it are kept. */
  static async remove(userId: Id, id: Id) {
    const recurring = await this.get(userId, id);
    await recurring.deleteOne();
  }

  /**
   * Record the current occurrence as a real expense/income (dated on its due date,
   * or `date`) and move to the next due date. The due date is claimed atomically
   * first, so a double tap — or two devices — can't record the same bill twice.
   */
  static async pay(userId: Id, id: Id, date?: Date | null) {
    const recurring = await this.get(userId, id);
    if (!recurring.isActive) throw createError('This recurring transaction is paused', 400);

    const dueDate = recurring.nextDueDate;
    const claimed = await this.advance(userId, recurring);

    const base = {
      amount: recurring.amount,
      categoryId: recurring.categoryId,
      description: recurring.description,
      date: date ? toUTCDayStart(date) : dueDate,
      recurringId: recurring._id as Types.ObjectId,
    };
    try {
      const transaction =
        recurring.type === 'expense'
          ? await ExpenseService.createExpense(userId, { ...base, paymentMethodId: recurring.paymentMethodId, status: 'confirmed' })
          : { income: await IncomeService.create(userId, { ...base, notes: recurring.notes, status: 'confirmed' }) };
      return { ...transaction, recurring: claimed };
    } catch (err) {
      // Recording failed: give the occurrence back so it can be paid again.
      await RecurringTransaction.updateOne({ _id: recurring._id, nextDueDate: claimed.nextDueDate }, { $set: { nextDueDate: dueDate } });
      throw err;
    }
  }

  /** Move to the next due date without recording anything. */
  static async skip(userId: Id, id: Id) {
    const recurring = await this.get(userId, id);
    return this.advance(userId, recurring);
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────

  private static async get(userId: Id, id: Id) {
    const recurring = Types.ObjectId.isValid(String(id)) ? await RecurringTransaction.findOne({ _id: id, userId }) : null;
    if (!recurring) throw createError('Recurring transaction not found', 404);
    return recurring;
  }

  /** Atomically move from the current due date to the next one; 409 if someone else just did. */
  private static async advance(userId: Id, recurring: IRecurringTransaction) {
    const next = nextDueDate(recurring.nextDueDate, recurring.frequency, recurring.startDate.getUTCDate());
    const moved = await RecurringTransaction.findOneAndUpdate(
      { _id: recurring._id, userId, nextDueDate: recurring.nextDueDate },
      { $set: { nextDueDate: next } },
      { new: true }
    );
    if (!moved) throw createError('This occurrence was already recorded or skipped — refresh to see the next one.', 409);
    return moved;
  }

  /** Expense bills use expense categories, income uses income ones; all must be the user's own. */
  private static checkReferences(userId: Id, type: string, categoryId?: Id, paymentMethodId?: Id) {
    return Promise.all([
      assertOwned(ExpenseCategory, userId, [categoryId], 'Category', { type }),
      assertOwned(PaymentMethod, userId, [paymentMethodId], 'Payment method'),
    ]);
  }
}
