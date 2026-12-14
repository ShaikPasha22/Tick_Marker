import { Types } from 'mongoose';
import { startOfMonth, subDays } from 'date-fns';
import { asyncHandler } from '../utils/asyncHandler';
import { parse } from '../utils/validate';
import { AuthRequest } from '../middleware/auth';
import { ExpenseService } from '../services/expense.service';
import { IncomeService } from '../services/income.service';
import { FinanceSetupService } from '../services/finance-setup.service';
import { exportFinance } from '../services/finance-export.service';
import {
  getFinancialDashboard, getFinancialSummary, getCategoryBreakdown, getDailySpending, getMonthlyData,
  getPaymentMethodBreakdown, getSpendingVelocity, generateFinancialInsights, getAvailableBalance,
  getAllTimeRange, getCalendarData,
} from '../services/financialAnalytics.service';
import {
  dateRangeQuery, yearMonthQuery, monthsQuery, listExpensesQuery, listIncomeQuery, listCategoriesQuery, exportQuery,
  createExpenseSchema, updateExpenseSchema, refundSchema, createIncomeSchema, updateIncomeSchema,
  settingsSchema, budgetSchema, createCategorySchema, updateCategorySchema, tagSchema,
  createPaymentMethodSchema, updatePaymentMethodSchema,
} from '../validators/finance.validators';

const uid = (req: AuthRequest) => new Types.ObjectId(req.userId!);

/** from/to from the query, defaulting to `defaultFrom` … now, swapped if reversed. */
function range(req: AuthRequest, defaultFrom: Date) {
  const q = parse(dateRangeQuery, req.query);
  let from = q.from ?? defaultFrom;
  let to = q.to ?? new Date();
  if (from > to) [from, to] = [to, from];
  return { from, to, all: q.all };
}

/** year/month from the query, defaulting to the current month. */
function yearMonth(req: AuthRequest) {
  const q = parse(yearMonthQuery, req.query);
  const now = new Date();
  return { year: q.year ?? now.getFullYear(), month: q.month ?? now.getMonth() + 1 };
}

// ─── Settings ────────────────────────────────────────────────────────────────

export const getSettings = asyncHandler(async (req, res) => {
  res.json({ settings: await FinanceSetupService.getSettings(req.userId!) });
});

export const updateSettings = asyncHandler(async (req, res) => {
  res.json({ settings: await FinanceSetupService.updateSettings(req.userId!, parse(settingsSchema, req.body)) });
});

// ─── Dashboard and analytics ─────────────────────────────────────────────────

// GET /api/finance/dashboard?from&to | all=true
export const getDashboard = asyncHandler(async (req, res) => {
  const r = range(req, startOfMonth(new Date()));
  const { from, to } = r.all ? await getAllTimeRange(uid(req)) : r;
  res.json(await getFinancialDashboard(uid(req), from, to));
});

export const getSummary = asyncHandler(async (req, res) => {
  const { from, to } = range(req, startOfMonth(new Date()));
  const [summary, balance] = await Promise.all([getFinancialSummary(uid(req), from, to), getAvailableBalance(uid(req))]);
  res.json({ summary, balance, from, to });
});

export const getCategories = asyncHandler(async (req, res) => {
  const { from, to } = range(req, startOfMonth(new Date()));
  res.json({ breakdown: await getCategoryBreakdown(uid(req), from, to), from, to });
});

export const getDaily = asyncHandler(async (req, res) => {
  const { from, to } = range(req, subDays(new Date(), 30));
  res.json({ daily: await getDailySpending(uid(req), from, to), from, to });
});

export const getMonthly = asyncHandler(async (req, res) => {
  const { months } = parse(monthsQuery, req.query);
  res.json({ monthly: await getMonthlyData(uid(req), months) });
});

export const getPaymentMethods = asyncHandler(async (req, res) => {
  const { from, to } = range(req, startOfMonth(new Date()));
  res.json({ breakdown: await getPaymentMethodBreakdown(uid(req), from, to) });
});

export const getInsights = asyncHandler(async (req, res) => {
  res.json({ insights: await generateFinancialInsights(uid(req)) });
});

export const getVelocity = asyncHandler(async (req, res) => {
  const { year, month } = yearMonth(req);
  res.json({ velocity: await getSpendingVelocity(uid(req), year, month) });
});

export const getCalendar = asyncHandler(async (req, res) => {
  const { year, month } = yearMonth(req);
  res.json({ calendar: await getCalendarData(uid(req), year, month), year, month });
});

// ─── Expenses ────────────────────────────────────────────────────────────────

export const getExpenses = asyncHandler(async (req, res) => {
  res.json(await ExpenseService.list(req.userId!, parse(listExpensesQuery, req.query)));
});

export const createExpense = asyncHandler(async (req, res) => {
  res.status(201).json(await ExpenseService.createExpense(req.userId!, parse(createExpenseSchema, req.body)));
});

export const getExpense = asyncHandler(async (req, res) => {
  res.json({ expense: await ExpenseService.get(req.userId!, req.params.id) });
});

export const updateExpense = asyncHandler(async (req, res) => {
  res.json({ expense: await ExpenseService.update(req.userId!, req.params.id, parse(updateExpenseSchema, req.body)) });
});

export const deleteExpense = asyncHandler(async (req, res) => {
  await ExpenseService.remove(req.userId!, req.params.id);
  res.json({ message: 'Expense deleted' });
});

export const restoreExpense = asyncHandler(async (req, res) => {
  await ExpenseService.restore(req.userId!, req.params.id);
  res.json({ message: 'Expense restored' });
});

export const createRefund = asyncHandler(async (req, res) => {
  res.status(201).json({ refund: await ExpenseService.refund(req.userId!, req.params.id, parse(refundSchema, req.body ?? {})) });
});

// ─── Income ──────────────────────────────────────────────────────────────────

export const getIncomes = asyncHandler(async (req, res) => {
  res.json(await IncomeService.list(req.userId!, parse(listIncomeQuery, req.query)));
});

export const createIncome = asyncHandler(async (req, res) => {
  res.status(201).json({ income: await IncomeService.create(req.userId!, parse(createIncomeSchema, req.body)) });
});

export const updateIncome = asyncHandler(async (req, res) => {
  res.json({ income: await IncomeService.update(req.userId!, req.params.id, parse(updateIncomeSchema, req.body)) });
});

export const deleteIncome = asyncHandler(async (req, res) => {
  await IncomeService.remove(req.userId!, req.params.id);
  res.json({ message: 'Income deleted' });
});

export const restoreIncome = asyncHandler(async (req, res) => {
  await IncomeService.restore(req.userId!, req.params.id);
  res.json({ message: 'Income restored' });
});

// ─── Budget ──────────────────────────────────────────────────────────────────

export const getBudget = asyncHandler(async (req, res) => {
  const { year, month } = yearMonth(req);
  res.json(await FinanceSetupService.getBudget(req.userId!, year, month));
});

export const upsertBudget = asyncHandler(async (req, res) => {
  res.json(await FinanceSetupService.upsertBudget(req.userId!, parse(budgetSchema, req.body)));
});

// ─── Categories, tags, payment methods ───────────────────────────────────────

export const getExpenseCategories = asyncHandler(async (req, res) => {
  res.json({ categories: await FinanceSetupService.listCategories(req.userId!, parse(listCategoriesQuery, req.query)) });
});

export const createExpenseCategory = asyncHandler(async (req, res) => {
  res.status(201).json({ category: await FinanceSetupService.createCategory(req.userId!, parse(createCategorySchema, req.body)) });
});

export const updateExpenseCategory = asyncHandler(async (req, res) => {
  res.json({ category: await FinanceSetupService.updateCategory(req.userId!, req.params.id, parse(updateCategorySchema, req.body)) });
});

export const archiveCategory = asyncHandler(async (req, res) => {
  res.json({ category: await FinanceSetupService.archiveCategory(req.userId!, req.params.id) });
});

export const restoreCategory = asyncHandler(async (req, res) => {
  res.json({ category: await FinanceSetupService.restoreCategory(req.userId!, req.params.id) });
});

export const getTags = asyncHandler(async (req, res) => {
  res.json({ tags: await FinanceSetupService.listTags(req.userId!) });
});

export const createTag = asyncHandler(async (req, res) => {
  res.status(201).json({ tag: await FinanceSetupService.createTag(req.userId!, parse(tagSchema, req.body)) });
});

export const deleteTag = asyncHandler(async (req, res) => {
  await FinanceSetupService.deleteTag(req.userId!, req.params.id);
  res.json({ message: 'Tag deleted' });
});

export const getPaymentMethodsList = asyncHandler(async (req, res) => {
  res.json({ methods: await FinanceSetupService.listPaymentMethods(req.userId!) });
});

export const createPaymentMethod = asyncHandler(async (req, res) => {
  res.status(201).json({ method: await FinanceSetupService.createPaymentMethod(req.userId!, parse(createPaymentMethodSchema, req.body)) });
});

export const updatePaymentMethod = asyncHandler(async (req, res) => {
  res.json({ method: await FinanceSetupService.updatePaymentMethod(req.userId!, req.params.id, parse(updatePaymentMethodSchema, req.body)) });
});

export const deletePaymentMethod = asyncHandler(async (req, res) => {
  await FinanceSetupService.removePaymentMethod(req.userId!, req.params.id);
  res.json({ message: 'Payment method removed' });
});

export const restorePaymentMethod = asyncHandler(async (req, res) => {
  res.json({ method: await FinanceSetupService.restorePaymentMethod(req.userId!, req.params.id) });
});

// ─── Export ──────────────────────────────────────────────────────────────────

// GET /api/finance/export?format=json|csv&from&to
export const exportFinanceData = asyncHandler(async (req, res) => {
  const result = await exportFinance(req.userId!, parse(exportQuery, req.query));
  if ('csv' in result) {
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="tickmark-finance-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(result.csv);
    return;
  }
  res.json(result.json);
});
