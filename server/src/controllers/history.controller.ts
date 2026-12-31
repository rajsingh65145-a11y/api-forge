import type { NextFunction, Request, Response } from 'express';
import * as historyService from '../services/history.service';
import { sendSuccess } from '../utils/apiResponse';
import { AppError } from '../utils/appError';
import type { ListHistoryQuery } from '../validators/history.validator';

export async function listHistory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const data = await historyService.listHistory(
      req.user.id,
      req.query as unknown as ListHistoryQuery
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'History retrieved successfully',
      data,
    });
  } catch (err) {
    next(err);
  }
}

export async function getHistoryStats(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const stats = await historyService.getHistoryStats(req.user.id);

    sendSuccess(res, {
      statusCode: 200,
      message: 'History statistics retrieved successfully',
      data: { stats },
    });
  } catch (err) {
    next(err);
  }
}

export async function getHistoryEntry(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const entry = await historyService.getHistoryById(
      req.user.id,
      String(req.params.id)
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'History entry retrieved successfully',
      data: { entry },
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteHistoryEntry(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    await historyService.deleteHistoryById(req.user.id, String(req.params.id));

    sendSuccess(res, {
      statusCode: 200,
      message: 'History entry deleted successfully',
      data: null,
    });
  } catch (err) {
    next(err);
  }
}

export async function clearHistory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const result = await historyService.clearUserHistory(req.user.id);

    sendSuccess(res, {
      statusCode: 200,
      message: 'History cleared successfully',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
