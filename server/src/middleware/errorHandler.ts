import { Request, Response, NextFunction } from 'express';
import { isLocalDev } from '../config/env';

export interface AppError extends Error {
  statusCode?: number;
  isOperational?: boolean;
}

export const errorHandler = (
  err: AppError,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // Bad input caught by Mongoose (missing/invalid fields, malformed ids) is the
  // client's fault: answer 400 with the reason instead of a generic 500.
  const isBadInput = err.name === 'ValidationError' || err.name === 'CastError' || err.name === 'BSONError';
  const statusCode = err.statusCode || (isBadInput ? 400 : 500);
  const message = err.isOperational || isBadInput ? err.message : 'Internal server error';

  if (isLocalDev) {
    console.error('❌ Error:', err);
    res.status(statusCode).json({
      message,
      stack: err.stack,
    });
    return;
  }

  res.status(statusCode).json({ message });
};

export const createError = (message: string, statusCode: number): AppError => {
  const err: AppError = new Error(message);
  err.statusCode = statusCode;
  err.isOperational = true;
  return err;
};

export const notFound = (req: Request, res: Response): void => {
  res.status(404).json({ message: `Route ${req.originalUrl} not found` });
};
