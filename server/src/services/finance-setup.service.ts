import { Types } from 'mongoose';
import { FinancialSettings } from '../models/FinancialSettings';
import { Budget } from '../models/Budget';
import { ExpenseCategory, DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from '../models/ExpenseCategory';
import { ExpenseTag } from '../models/ExpenseTag';
import { PaymentMethod } from '../models/PaymentMethod';
import { Expense } from '../models/Expense';
import { getBudgetStatus } from './financialAnalytics.service';
import { createError } from '../middleware/errorHandler';
import { assertOwned } from '../utils/ownership';
import type {
  SettingsInput, BudgetInput, CreateCategoryInput, UpdateCategoryInput,
} from '../validators/finance.validators';

type Id = string | Types.ObjectId;
const oid = (id: Id) => new Types.ObjectId(String(id));

/**
 * The parts of finance a user sets up once and adjusts now and then: settings
 * (opening balance, currency, alert thresholds), monthly budgets, categories,
 * tags and payment methods.
 */
export class FinanceSetupService {
  // ─── Settings ──────────────────────────────────────────────────────────────

  static async getSettings(userId: Id) {
    return (await FinancialSettings.findOne({ userId })) ?? FinancialSettings.create({ userId });
  }

  static async updateSettings(userId: Id, data: SettingsInput) {
    return FinancialSettings.findOneAndUpdate({ userId }, { $set: data }, { new: true, upsert: true, runValidators: true });
  }

  // ─── Budgets (one per month) ───────────────────────────────────────────────

  static async getBudget(userId: Id, year: number, month: number) {
    const [budget, status] = await Promise.all([
      Budget.findOne({ userId, year, month }),
      getBudgetStatus(oid(userId), year, month),
    ]);
    return { budget, status };
  }

  static async upsertBudget(userId: Id, { year, month, overall, categoryBudgets, carryForward }: BudgetInput) {
    await assertOwned(ExpenseCategory, userId, categoryBudgets.map((c) => c.categoryId), 'Category', { type: 'expense' });
    const budget = await Budget.findOneAndUpdate(
      { userId, year, month },
      { $set: { overall, categoryBudgets, carryForward } },
      { new: true, upsert: true, runValidators: true }
    );
    return { budget, status: await getBudgetStatus(oid(userId), year, month) };
  }

  // ─── Categories ────────────────────────────────────────────────────────────

  /** Categories, seeding the defaults for accounts that have none at all. */
  static async listCategories(userId: Id, filter: { type?: string; status: string }) {
    const query = { userId, status: filter.status, ...(filter.type && { type: filter.type }) };
    let categories = await ExpenseCategory.find(query).sort({ order: 1, name: 1 });
    if (categories.length === 0 && (await ExpenseCategory.countDocuments({ userId })) === 0) {
      await ExpenseCategory.insertMany([
        ...DEFAULT_EXPENSE_CATEGORIES.map((c) => ({ ...c, userId, type: 'expense', isDefault: true })),
        ...DEFAULT_INCOME_CATEGORIES.map((c) => ({ ...c, userId, type: 'income', isDefault: true })),
      ]);
      categories = await ExpenseCategory.find(query).sort({ order: 1, name: 1 });
    }
    return categories;
  }

  static async createCategory(userId: Id, data: CreateCategoryInput) {
    return ExpenseCategory.create({ ...data, userId });
  }

  static async updateCategory(userId: Id, categoryId: Id, data: UpdateCategoryInput) {
    const category = await ExpenseCategory.findOneAndUpdate({ _id: categoryId, userId }, { $set: data }, { new: true, runValidators: true });
    if (!category) throw createError('Category not found', 404);
    return category;
  }

  /** Archived categories disappear from pickers; past transactions keep them. */
  static async archiveCategory(userId: Id, categoryId: Id) {
    const category = await ExpenseCategory.findOneAndUpdate({ _id: categoryId, userId }, { status: 'archived' }, { new: true });
    if (!category) throw createError('Category not found', 404);
    return category;
  }

  /** Undo an archive. */
  static async restoreCategory(userId: Id, categoryId: Id) {
    const category = await ExpenseCategory.findOneAndUpdate({ _id: categoryId, userId }, { status: 'active' }, { new: true });
    if (!category) throw createError('Category not found', 404);
    return category;
  }

  // ─── Tags ──────────────────────────────────────────────────────────────────

  static async listTags(userId: Id) {
    return ExpenseTag.find({ userId }).sort({ usageCount: -1, name: 1 });
  }

  static async createTag(userId: Id, data: { name: string; color?: string }) {
    if (await ExpenseTag.exists({ userId, name: data.name })) throw createError('A tag with that name already exists', 400);
    return ExpenseTag.create({ ...data, userId });
  }

  /** Delete a tag and take it off the expenses that used it. */
  static async deleteTag(userId: Id, tagId: Id) {
    const tag = await ExpenseTag.findOneAndDelete({ _id: tagId, userId });
    if (tag) await Expense.updateMany({ userId, tagIds: tag._id }, { $pull: { tagIds: tag._id } });
  }

  // ─── Payment methods ───────────────────────────────────────────────────────

  static async listPaymentMethods(userId: Id) {
    return PaymentMethod.find({ userId, isActive: true }).sort({ isDefault: -1, name: 1 });
  }

  static async createPaymentMethod(userId: Id, data: { name: string; icon?: string; isDefault?: boolean }) {
    if (data.isDefault) await PaymentMethod.updateMany({ userId }, { isDefault: false }); // only one default
    return PaymentMethod.create({ ...data, userId });
  }

  static async updatePaymentMethod(userId: Id, methodId: Id, data: { name?: string; icon?: string; isDefault?: boolean }) {
    if (data.isDefault) await PaymentMethod.updateMany({ userId, _id: { $ne: methodId } }, { isDefault: false });
    const method = await PaymentMethod.findOneAndUpdate({ _id: methodId, userId }, { $set: data }, { new: true, runValidators: true });
    if (!method) throw createError('Payment method not found', 404);
    return method;
  }

  /** Hidden from pickers; past expenses keep showing it. */
  static async removePaymentMethod(userId: Id, methodId: Id) {
    await PaymentMethod.findOneAndUpdate({ _id: methodId, userId }, { isActive: false });
  }

  /** Undo a remove. */
  static async restorePaymentMethod(userId: Id, methodId: Id) {
    const method = await PaymentMethod.findOneAndUpdate({ _id: methodId, userId }, { isActive: true }, { new: true });
    if (!method) throw createError('Payment method not found', 404);
    return method;
  }
}
