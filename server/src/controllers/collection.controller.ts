import type { NextFunction, Request, Response } from 'express';
import * as collectionService from '../services/collection.service';
import { sendSuccess } from '../utils/apiResponse';
import { AppError } from '../utils/appError';
import type {
  CreateCollectionInput,
  UpdateCollectionInput,
} from '../validators/collection.validator';

export async function createCollection(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const collection = await collectionService.createCollection(
      req.user.id,
      req.body as CreateCollectionInput
    );

    sendSuccess(res, {
      statusCode: 201,
      message: 'Collection created successfully',
      data: { collection },
    });
  } catch (err) {
    next(err);
  }
}

export async function listCollections(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const includeDetails = req.query.include === 'details';
    const collections = await collectionService.listCollections(
      req.user.id,
      includeDetails
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Collections retrieved successfully',
      data: { collections },
    });
  } catch (err) {
    next(err);
  }
}

export async function getCollection(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const collection = await collectionService.getCollectionById(
      req.user.id,
      String(req.params.id)
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Collection retrieved successfully',
      data: { collection },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateCollection(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const collection = await collectionService.updateCollection(
      req.user.id,
      String(req.params.id),
      req.body as UpdateCollectionInput
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Collection updated successfully',
      data: { collection },
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteCollection(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    await collectionService.deleteCollection(req.user.id, String(req.params.id));

    sendSuccess(res, {
      statusCode: 200,
      message: 'Collection deleted successfully',
      data: null,
    });
  } catch (err) {
    next(err);
  }
}
