import { Model, Types } from 'mongoose';
import { createError } from '../middleware/errorHandler';

type Id = string | Types.ObjectId;

/**
 * Throw 400 unless every given id is a document of `model` owned by `userId`.
 * Use it for ids a client sends in a body (category, tags, payment method …),
 * so nobody can attach — and later read, via populate — another user's records.
 * `extra` adds conditions, e.g. { type: 'expense' }.
 */
export async function assertOwned(
  model: Model<any>,
  userId: Id,
  ids: (Id | null | undefined)[],
  what: string,
  extra: Record<string, unknown> = {}
): Promise<void> {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (unique.length === 0) return;
  const found = await model.countDocuments({ _id: { $in: unique }, userId, ...extra });
  if (found !== unique.length) throw createError(`${what} not found`, 400);
}
