import { z } from 'zod';
import { objectId, requiredNumber, optionalNumber } from '../utils/validate';

// ─── Trips ───────────────────────────────────────────────────────────────────

const tripFields = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  destination: z.string().optional(),
  description: z.string().optional(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  budget: requiredNumber.refine((n) => n >= 0, 'Budget cannot be negative'),
  currency: z.string().optional(),
  status: z.enum(['upcoming', 'active', 'completed', 'archived']).optional(),
  coverImage: z.string().optional(),
  notes: z.string().optional(),
});

export const createTripSchema = tripFields.refine((t) => t.endDate >= t.startDate, {
  message: 'End date must be on or after the start date',
  path: ['endDate'],
});
export const updateTripSchema = tripFields.partial();

export const listTripsQuery = z.object({
  scope: z.enum(['mine', 'shared']).default('mine'),
  status: z.enum(['upcoming', 'active', 'completed', 'archived']).optional(),
});

export const participantSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  avatar: z.string().optional(),
});

export const tripCategorySchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  icon: z.string().default('📌'),
  color: z.string().default('#64748b'),
  budget: optionalNumber,
});

// ─── Trip expenses ───────────────────────────────────────────────────────────

// userId (who added it), paidByType and the finance link are set by the server.
const expenseFields = z.object({
  amount: requiredNumber.refine((n) => n > 0, 'Amount must be more than 0'),
  currency: z.string().optional(),
  date: z.coerce.date(),
  time: z.string().optional(),
  description: z.string().optional(),
  categoryId: objectId,
  paidBy: objectId,
  paymentMethod: z.string().optional(),
  tags: z.array(z.string()).optional(),
  notes: z.string().optional(),
  status: z.enum(['confirmed', 'planned']).optional(),
  includeInMainFinance: z.boolean().optional(),
});

export const createTripExpenseSchema = expenseFields;
export const updateTripExpenseSchema = expenseFields.partial();

export const listTripExpensesQuery = z.object({
  categoryId: objectId.optional(),
  paidBy: objectId.optional(),
});

// ─── Collaboration ───────────────────────────────────────────────────────────

export const emailInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
});

// When joining, a person can claim one of the names the owner already added.
export const joinTripSchema = z.object({
  participantId: objectId.optional(),
});

export type CreateTripInput = z.infer<typeof createTripSchema>;
export type UpdateTripInput = z.infer<typeof updateTripSchema>;
export type TripCategoryInput = z.infer<typeof tripCategorySchema>;
export type CreateTripExpenseInput = z.infer<typeof createTripExpenseSchema>;
export type UpdateTripExpenseInput = z.infer<typeof updateTripExpenseSchema>;
