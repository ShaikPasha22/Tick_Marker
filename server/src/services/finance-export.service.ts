import { Types } from 'mongoose';
import { Expense } from '../models/Expense';
import { Income } from '../models/Income';
import { toUTCDayStart, toUTCDayEnd } from './financialAnalytics.service';

type Id = string | Types.ObjectId;

// Quote a CSV cell so commas, quotes and newlines stay inside it, and prefix
// values starting with = + - @ so spreadsheets don't run them as formulas.
const csvCell = (value: unknown): string => {
  let s = String(value ?? '');
  if (typeof value === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Expenses and income for download, as JSON or as one CSV sheet. */
export async function exportFinance(userId: Id, opts: { format: 'json' | 'csv'; from?: Date | null; to?: Date | null }) {
  const filter: Record<string, unknown> = { userId, deletedAt: { $exists: false } };
  if (opts.from || opts.to) {
    filter.date = {
      ...(opts.from && { $gte: toUTCDayStart(opts.from) }),
      ...(opts.to && { $lte: toUTCDayEnd(opts.to) }),
    };
  }

  const [expenses, incomes] = await Promise.all([
    Expense.find(filter).sort({ date: -1 }).populate('categoryId', 'name').populate('paymentMethodId', 'name').lean(),
    Income.find(filter).sort({ date: -1 }).populate('categoryId', 'name').lean(),
  ]);
  if (opts.format === 'json') return { json: { expenses, incomes, exportedAt: new Date().toISOString() } };

  const rows = [
    ...expenses.map((e: any) => [e.date.toISOString().slice(0, 10), e.isRefund ? 'refund' : 'expense', e.amount, e.categoryId?.name ?? '', e.description ?? '', e.paymentMethodId?.name ?? '', e.status]),
    ...incomes.map((i: any) => [i.date.toISOString().slice(0, 10), 'income', i.amount, i.categoryId?.name ?? '', i.description ?? '', '', i.status]),
  ].sort((a, b) => String(b[0]).localeCompare(String(a[0])));

  const csv = ['Date,Type,Amount,Category,Description,PaymentMethod,Status', ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  return { csv };
}
