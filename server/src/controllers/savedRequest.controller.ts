import type { NextFunction, Request, Response } from 'express';
import * as savedRequestService from '../services/savedRequest.service';
import { sendSuccess } from '../utils/apiResponse';
import { AppError } from '../utils/appError';
import type {
  CreateSavedRequestInput,
  UpdateSavedRequestInput,
} from '../validators/savedRequest.validator';

export async function createSavedRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const savedRequest = await savedRequestService.createSavedRequest(
      req.user.id,
      String(req.params.collectionId),
      req.body as CreateSavedRequestInput
    );

    sendSuccess(res, {
      statusCode: 201,
      message: 'Request saved successfully',
      data: { request: savedRequest },
    });
  } catch (err) {
    next(err);
  }
}

export async function listSavedRequests(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const folderId =
      typeof req.query.folderId === 'string' ? req.query.folderId : undefined;
    const requests = await savedRequestService.listSavedRequests(
      req.user.id,
      String(req.params.collectionId),
      folderId
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Requests retrieved successfully',
      data: { requests },
    });
  } catch (err) {
    next(err);
  }
}

export async function getSavedRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const savedRequest = await savedRequestService.getSavedRequestById(
      req.user.id,
      String(req.params.id)
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Request retrieved successfully',
      data: { request: savedRequest },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateSavedRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const savedRequest = await savedRequestService.updateSavedRequest(
      req.user.id,
      String(req.params.id),
      req.body as UpdateSavedRequestInput
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Request updated successfully',
      data: { request: savedRequest },
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteSavedRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    await savedRequestService.deleteSavedRequest(
      req.user.id,
      String(req.params.id)
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Request deleted successfully',
      data: null,
    });
  } catch (err) {
    next(err);
  }
}

export async function duplicateSavedRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const savedRequest = await savedRequestService.duplicateSavedRequest(
      req.user.id,
      String(req.params.id)
    );

    sendSuccess(res, {
      statusCode: 201,
      message: 'Request duplicated successfully',
      data: { request: savedRequest },
    });
  } catch (err) {
    next(err);
  }
}
