import { Response, NextFunction, RequestHandler } from 'express';
import { AuthRequest } from '../middleware/auth';

type Handler = (req: AuthRequest, res: Response, next: NextFunction) => Promise<unknown>;

/**
 * Wraps an async route handler so a thrown error or rejected promise reaches the
 * error handler. Controllers can then just `throw` instead of try/catch + next().
 */
export const asyncHandler =
  (fn: Handler): RequestHandler =>
  (req, res, next) => {
    fn(req as AuthRequest, res, next).catch(next);
  };
