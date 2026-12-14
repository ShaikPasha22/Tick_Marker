import { Types } from 'mongoose';
import { Expense } from '../models/Expense';
import { ExpenseCategory } from '../models/ExpenseCategory';
import { ExpenseTag } from '../models/ExpenseTag';
import { PaymentMethod } from '../models/PaymentMethod';
import { detectUnusualSpending, getNewlyCrossedBudgetAlerts, toUTCDayStart, toUTCDayEnd } from './financialAnalytics.service';
import { createError } from '../middleware/errorHandler';
import { assertOwned } from '../utils/ownership';
import type { ListExpensesQuery, UpdateExpenseInput, RefundInput } from '../validators/finance.validators';

type Id = string | Types.ObjectId;

/** Fields a new expense can carry (the API validates them; the assistant and recurring bills call this too). */
export interface NewExpense {
  amount: number;
  date?: Date | string;
  time?: string;
  categoryId: Id;
  tagIds?: Id[];
  paymentMethodId?: Id;
  description?: string;
  notes?: string;
  status?: 'confirmed' | 'pending' | 'cancelled';
  receiptUrl?: string;
  recurringId?: Id; // set when recorded from a recurring bill
}

const withRefs = (query: any) =>
  query
    .populate('categoryId', 'name icon color')
    .populate('tagIds', 'name color')
    .populate('paymentMethodId', 'name icon');

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Expenses (soft-deleted via deletedAt) and refunds. Every query is scoped to the user. */
export class ExpenseService {
  static async list(userId: Id, q: ListExpensesQuery) {
    const filter: Record<string, unknown> = { userId, deletedAt: { $exists: false } };
    if (q.from || q.to) {
      filter.date = {
        ...(q.from && { $gte: toUTCDayStart(q.from) }),
        ...(q.to && { $lte: toUTCDayEnd(q.to) }),
      };
    }
    if (q.categoryId) filter.categoryId = q.categoryId;
    if (q.status) filter.status = q.status;
    if (q.paymentMethodId) filter.paymentMethodId = q.paymentMethodId;
    if (q.tagIds?.length) filter.tagIds = { $in: q.tagIds };
    // Plain text search: escape the input so it can't be used as a (slow) regex.
    if (q.search) filter.description = { $regex: escapeRegex(q.search), $options: 'i' };

    const [expenses, total] = await Promise.all([
      withRefs(Expense.find(filter).sort({ date: -1, createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit)).lean(),
      Expense.countDocuments(filter),
    ]);
    return { expenses, total, page: q.page, limit: q.limit, pages: Math.ceil(total / q.limit) };
  }

  static async get(userId: Id, expenseId: Id) {
    const expense = await withRefs(Expense.findOne({ _id: expenseId, userId, deletedAt: { $exists: false } }));
    if (!expense) throw createError('Expense not found', 404);
    return expense;
  }

  /** Create an expense; also reports unusual spending and newly crossed budget alerts. */
  static async createExpense(userId: Id, data: NewExpense) {
    await this.checkReferences(userId, data);
    const expense = await Expense.create({ ...data, userId, tagIds: data.tagIds ?? [] });

    const unusualWarning = await detectUnusualSpending(new Types.ObjectId(String(userId)), expense.categoryId, expense.amount);
    // Budgets this expense pushed past an alert threshold (only confirmed spending counts).
    const budgetAlerts =
      expense.status === 'confirmed' && !expense.isRefund
        ? await getNewlyCrossedBudgetAlerts(new Types.ObjectId(String(userId)), expense)
        : [];

    return { expense: await withRefs(Expense.findById(expense._id)).lean(), unusualWarning, budgetAlerts };
  }

  static async update(userId: Id, expenseId: Id, data: UpdateExpenseInput) {
    await this.checkReferences(userId, data);
    const expense = await withRefs(
      Expense.findOneAndUpdate({ _id: expenseId, userId, deletedAt: { $exists: false } }, { $set: data }, { new: true, runValidators: true })
    );
    if (!expense) throw createError('Expense not found', 404);
    return expense;
  }

  /** Soft delete: kept in the database with deletedAt, hidden everywhere. */
  static async remove(userId: Id, expenseId: Id) {
    const expense = await Expense.findOneAndUpdate(
      { _id: expenseId, userId, deletedAt: { $exists: false } },
      { deletedAt: new Date() }
    );
    if (!expense) throw createError('Expense not found', 404);
  }

  /** Undo a delete. */
  static async restore(userId: Id, expenseId: Id) {
    const expense = await Expense.findOneAndUpdate({ _id: expenseId, userId, deletedAt: { $exists: true } }, { $unset: { deletedAt: 1 } });
    if (!expense) throw createError('Expense not found', 404);
  }

  /** Record money back for an expense (all of it by default, never more than it). */
  static async refund(userId: Id, expenseId: Id, data: RefundInput) {
    const original = await Expense.findOne({ _id: expenseId, userId, deletedAt: { $exists: false } });
    if (!original) throw createError('Expense not found', 404);
    const amount = data.amount ?? original.amount;
    if (amount > original.amount) throw createError("A refund can't be more than the original expense", 400);

    return Expense.create({
      userId,
      amount,
      date: data.date ?? new Date(),
      categoryId: original.categoryId,
      paymentMethodId: original.paymentMethodId,
      description: data.description ?? `Refund: ${original.description ?? 'expense'}`,
      status: 'confirmed',
      isRefund: true,
      refundForExpenseId: original._id,
    });
  }

  /** Category (an expense category), tags and payment method must be the user's own. */
  private static async checkReferences(userId: Id, data: { categoryId?: Id; tagIds?: Id[]; paymentMethodId?: Id }) {
    await Promise.all([
      assertOwned(ExpenseCategory, userId, [data.categoryId], 'Category', { type: 'expense' }),
      assertOwned(ExpenseTag, userId, data.tagIds ?? [], 'Tag'),
      assertOwned(PaymentMethod, userId, [data.paymentMethodId], 'Payment method'),
    ]);
  }
}
