import { z, ZodTypeAny } from 'zod';
import { Types } from 'mongoose';
import { createError } from '../middleware/errorHandler';

/**
 * Validate request input against a schema. Returns only the fields the schema
 * lists (anything else is dropped) or throws a 400 naming the first problem.
 */
export const parse = <S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> => {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue.path.join('.');
    throw createError(field ? `${field}: ${issue.message}` : issue.message, 400);
  }
  return result.data;
};

// ─── Reusable field types ────────────────────────────────────────────────────

export const objectId = z.string().refine((v) => Types.ObjectId.isValid(v), 'Invalid id');

/** A date from JSON or a query string. '' (an empty form field) counts as not set; null clears it. */
export const optionalDate = z.preprocess(
  (v) => (v === '' ? undefined : v),
  z.coerce.date().nullable().optional()
);

// Numbers from form inputs may arrive as text ("20"); '' and null count as not set.
const blankToUndefined = (v: unknown) => (v === '' || v === null ? undefined : v);
export const requiredNumber = z.preprocess(blankToUndefined, z.coerce.number({ invalid_type_error: 'Must be a number' }));
export const optionalNumber = z.preprocess(blankToUndefined, z.coerce.number({ invalid_type_error: 'Must be a number' }).optional());

/** 'true' / 'false' from a query string, as a boolean. */
export const queryBoolean = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => v === 'true');
