import { asyncHandler } from '../utils/asyncHandler';
import { parse } from '../utils/validate';
import { RecurringService } from '../services/recurring.service';
import { createRecurringSchema, updateRecurringSchema, payRecurringSchema } from '../validators/finance.validators';

// GET /api/finance/recurring
export const getRecurring = asyncHandler(async (req, res) => {
  res.json({ recurring: await RecurringService.list(req.userId!) });
});

// POST /api/finance/recurring
export const createRecurring = asyncHandler(async (req, res) => {
  res.status(201).json({ recurring: await RecurringService.create(req.userId!, parse(createRecurringSchema, req.body)) });
});

// PATCH /api/finance/recurring/:id
export const updateRecurring = asyncHandler(async (req, res) => {
  res.json({ recurring: await RecurringService.update(req.userId!, req.params.id, parse(updateRecurringSchema, req.body)) });
});

// DELETE /api/finance/recurring/:id — transactions already recorded from it are kept
export const deleteRecurring = asyncHandler(async (req, res) => {
  await RecurringService.remove(req.userId!, req.params.id);
  res.json({ message: 'Recurring transaction deleted' });
});

// POST /api/finance/recurring/:id/pay — record this occurrence and move to the next due date
export const payRecurring = asyncHandler(async (req, res) => {
  const { date } = parse(payRecurringSchema, req.body ?? {});
  res.status(201).json(await RecurringService.pay(req.userId!, req.params.id, date));
});

// POST /api/finance/recurring/:id/skip — move to the next due date without recording
export const skipRecurring = asyncHandler(async (req, res) => {
  res.json({ recurring: await RecurringService.skip(req.userId!, req.params.id) });
});
