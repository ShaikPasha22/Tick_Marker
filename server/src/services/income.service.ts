import { Types } from 'mongoose';
import { Income } from '../models/Income';
import { ExpenseCategory } from '../models/ExpenseCategory';
import { toUTCDayStart, toUTCDayEnd } from './financialAnalytics.service';
import { createError } from '../middleware/errorHandler';
import { assertOwned } from '../utils/ownership';
import type { ListIncomeQuery, CreateIncomeInput, UpdateIncomeInput } from '../validators/finance.validators';

type Id = string | Types.ObjectId;

const withCategory = (query: any) => query.populate('categoryId', 'name icon color');

/** Income records (soft-deleted via deletedAt). Every query is scoped to the user. */
export class IncomeService {
  static async list(userId: Id, q: ListIncomeQuery) {
    const filter: Record<string, unknown> = { userId, deletedAt: { $exists: false } };
    if (q.from || q.to) {
      filter.date = {
        ...(q.from && { $gte: toUTCDayStart(q.from) }),
        ...(q.to && { $lte: toUTCDayEnd(q.to) }),
      };
    }
    if (q.categoryId) filter.categoryId = q.categoryId;
    if (q.status) filter.status = q.status;

    const [incomes, total] = await Promise.all([
      withCategory(Income.find(filter).sort({ date: -1, createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit)).lean(),
      Income.countDocuments(filter),
    ]);
    return { incomes, total, page: q.page, limit: q.limit };
  }

  static async create(userId: Id, data: Omit<CreateIncomeInput, 'categoryId'> & { categoryId: Id; recurringId?: Id }) {
    await this.checkCategory(userId, data.categoryId);
    const income = await Income.create({ ...data, userId });
    return withCategory(Income.findById(income._id)).lean();
  }

  static async update(userId: Id, incomeId: Id, data: UpdateIncomeInput) {
    await this.checkCategory(userId, data.categoryId);
    const income = await withCategory(
      Income.findOneAndUpdate({ _id: incomeId, userId, deletedAt: { $exists: false } }, { $set: data }, { new: true, runValidators: true })
    );
    if (!income) throw createError('Income not found', 404);
    return income;
  }

  static async remove(userId: Id, incomeId: Id) {
    const income = await Income.findOneAndUpdate({ _id: incomeId, userId, deletedAt: { $exists: false } }, { deletedAt: new Date() });
    if (!income) throw createError('Income not found', 404);
  }

  /** Undo a delete. */
  static async restore(userId: Id, incomeId: Id) {
    const income = await Income.findOneAndUpdate({ _id: incomeId, userId, deletedAt: { $exists: true } }, { $unset: { deletedAt: 1 } });
    if (!income) throw createError('Income not found', 404);
  }

  /** Income must use one of the user's own income categories. */
  private static checkCategory(userId: Id, categoryId?: Id) {
    return assertOwned(ExpenseCategory, userId, [categoryId], 'Category', { type: 'income' });
  }
}
