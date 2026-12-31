import type { NextFunction, Request, Response } from 'express';
import { performance } from 'node:perf_hooks';
import { recordExecutionHistory } from '../services/history.service';
import { executeHttpRequest } from '../services/requestExecution.service';
import { sendSuccess } from '../utils/apiResponse';
import { AppError } from '../utils/appError';
import type { ExecuteRequestInput } from '../validators/request.validator';

export async function executeRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) {
    next(new AppError('Authentication required', 401));
    return;
  }

  const input = req.body as ExecuteRequestInput;
  const startTime = performance.now();

  try {
    const result = await executeHttpRequest(input);

    await recordExecutionHistory({
      userId: req.user.id,
      input,
      result,
    });

    sendSuccess(res, {
      statusCode: 200,
      message: 'Request executed successfully',
      data: result,
    });
  } catch (err) {
    const elapsedMs = Math.max(1, Math.round(performance.now() - startTime));
    try {
      await recordExecutionHistory({
        userId: req.user.id,
        input,
        error: err,
        elapsedMs,
      });
    } catch (historyErr) {
      next(historyErr);
      return;
    }
    next(err);
  }
}
