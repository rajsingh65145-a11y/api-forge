import type { NextFunction, Request, Response } from 'express';
import * as folderService from '../services/folder.service';
import { sendSuccess } from '../utils/apiResponse';
import { AppError } from '../utils/appError';
import type {
  CreateFolderInput,
  UpdateFolderInput,
} from '../validators/folder.validator';

export async function createFolder(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const folder = await folderService.createFolder(
      req.user.id,
      String(req.params.collectionId),
      req.body as CreateFolderInput
    );

    sendSuccess(res, {
      statusCode: 201,
      message: 'Folder created successfully',
      data: { folder },
    });
  } catch (err) {
    next(err);
  }
}

export async function listFolders(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const folders = await folderService.listFolders(
      req.user.id,
      String(req.params.collectionId)
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Folders retrieved successfully',
      data: { folders },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateFolder(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const folder = await folderService.updateFolder(
      req.user.id,
      String(req.params.id),
      req.body as UpdateFolderInput
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Folder updated successfully',
      data: { folder },
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteFolder(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const result = await folderService.deleteFolder(
      req.user.id,
      String(req.params.id)
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Folder deleted successfully',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
