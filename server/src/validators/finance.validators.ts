import { z } from 'zod';
import { objectId, optionalDate, requiredNumber, optionalNumber, queryBoolean } from '../utils/validate';

/** An optional id where '' or null from a form means "none". */
const optionalId = z.preprocess((v) => (v === '' || v === null ? undefined : v), objectId.optional());
const positiveAmount = requiredNumber.refine((n) => n > 0, 'Amount must be more than 0');
const nonNegative = (label: string) => optionalNumber.refine((n) => n === undefined || n >= 0, `${label} cannot be negative`);
const status = z.enum(['confirmed', 'pending', 'cancelled']);

// ─── Queries ─────────────────────────────────────────────────────────────────

export const dateRangeQuery = z.object({
  from: optionalDate,
  to: optionalDate,
  all: queryBoolean, // the whole history (Overview "All time")
});

export const yearMonthQuery = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
});

// Capped: each month is its own aggregation.
export const monthsQuery = z.object({ months: z.coerce.number().int().min(1).max(36).default(12) });

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
};

export const listExpensesQuery = z.object({
  from: optionalDate,
  to: optionalDate,
  categoryId: objectId.optional(),
  paymentMethodId: objectId.optional(),
  tagIds: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').filter(Boolean) : undefined))
    .pipe(z.array(objectId).optional()),
  status: status.optional(),
  search: z.string().trim().max(100).optional(),
  ...pagination,
});

export const listIncomeQuery = z.object({
  from: optionalDate,
  to: optionalDate,
  categoryId: objectId.optional(),
  status: status.optional(),
  ...pagination,
});

export const listCategoriesQuery = z.object({
  type: z.enum(['expense', 'income']).optional(),
  status: z.enum(['active', 'archived']).default('active'),
});

export const exportQuery = z.object({
  format: z.enum(['json', 'csv']).default('json'),
  from: optionalDate,
  to: optionalDate,
});

// ─── Expenses and income ─────────────────────────────────────────────────────
// userId, deletedAt and the refund / recurring links are set by the server.

const expenseFields = z.object({
  amount: positiveAmount,
  date: z.coerce.date(),
  time: z.string().optional(),
  categoryId: objectId,
  tagIds: z.array(objectId).optional(),
  paymentMethodId: optionalId,
  description: z.string().optional(),
  notes: z.string().optional(),
  status: status.optional(),
  receiptUrl: z.string().optional(),
});
export const createExpenseSchema = expenseFields;
export const updateExpenseSchema = expenseFields.partial();

export const refundSchema = z.object({
  amount: optionalNumber.refine((n) => n === undefined || n > 0, 'Amount must be more than 0'),
  date: optionalDate,
  description: z.string().optional(),
});

const incomeFields = z.object({
  amount: positiveAmount,
  date: z.coerce.date(),
  time: z.string().optional(),
  categoryId: objectId,
  description: z.string().optional(),
  notes: z.string().optional(),
  status: status.optional(),
});
export const createIncomeSchema = incomeFields;
export const updateIncomeSchema = incomeFields.partial();

// ─── Setup: settings, budget, categories, tags, payment methods ──────────────

export const settingsSchema = z.object({
  openingBalance: nonNegative('Opening balance'),
  currency: z.string().optional(),
  currencySymbol: z.string().optional(),
  lowBalanceThreshold: nonNegative('Low-balance threshold'),
  budgetAlertThresholds: z.array(z.number().min(1).max(100)).optional(),
  setupCompleted: z.boolean().optional(),
});

export const budgetSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  overall: nonNegative('Budget').default(0),
  categoryBudgets: z.array(z.object({ categoryId: objectId, amount: z.number().min(0) })).default([]),
  carryForward: z.boolean().default(false),
});

const categoryFields = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  icon: z.string().optional(),
  color: z.string().optional(),
  description: z.string().optional(),
  order: z.number().int().optional(),
});
export const createCategorySchema = categoryFields.extend({ type: z.enum(['expense', 'income']) });
export const updateCategorySchema = categoryFields.partial(); // type is fixed once created

export const tagSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  color: z.string().optional(),
});

const paymentMethodFields = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  icon: z.string().optional(),
  isDefault: z.boolean().optional(),
});
export const createPaymentMethodSchema = paymentMethodFields;
export const updatePaymentMethodSchema = paymentMethodFields.partial();

// ─── Recurring bills and income ──────────────────────────────────────────────

const recurringFields = z.object({
  type: z.enum(['expense', 'income']),
  amount: positiveAmount,
  description: z.string().trim().min(1, 'Description is required'),
  frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']),
  categoryId: objectId,
  paymentMethodId: optionalId,
  notes: z.string().optional(),
  isActive: z.boolean().optional(),
  startDate: z.coerce.date(),
  nextDueDate: optionalDate,
});
export const createRecurringSchema = recurringFields;
export const updateRecurringSchema = recurringFields.partial();
export const payRecurringSchema = z.object({ date: optionalDate });

export type ListExpensesQuery = z.infer<typeof listExpensesQuery>;
export type ListIncomeQuery = z.infer<typeof listIncomeQuery>;
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
export type RefundInput = z.infer<typeof refundSchema>;
export type CreateIncomeInput = z.infer<typeof createIncomeSchema>;
export type UpdateIncomeInput = z.infer<typeof updateIncomeSchema>;
export type SettingsInput = z.infer<typeof settingsSchema>;
export type BudgetInput = z.infer<typeof budgetSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type CreateRecurringInput = z.infer<typeof createRecurringSchema>;
export type UpdateRecurringInput = z.infer<typeof updateRecurringSchema>;
