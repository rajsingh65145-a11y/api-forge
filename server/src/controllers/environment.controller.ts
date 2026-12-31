import type { NextFunction, Request, Response } from 'express';
import * as environmentService from '../services/environment.service';
import { sendSuccess } from '../utils/apiResponse';
import { AppError } from '../utils/appError';
import type {
  CreateEnvironmentInput,
  CreateVariableInput,
  SetActiveEnvironmentInput,
  UpdateEnvironmentInput,
  UpdateVariableInput,
} from '../validators/environment.validator';

export async function createEnvironment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const environment = await environmentService.createEnvironment(
      req.user.id,
      req.body as CreateEnvironmentInput
    );

    sendSuccess(res, {
      statusCode: 201,
      message: 'Environment created successfully',
      data: { environment },
    });
  } catch (err) {
    next(err);
  }
}

export async function listEnvironments(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const includeDetails = req.query.include === 'details';
    const environments = await environmentService.listEnvironments(
      req.user.id,
      includeDetails
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Environments retrieved successfully',
      data: { environments },
    });
  } catch (err) {
    next(err);
  }
}

export async function getEnvironment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const environment = await environmentService.getEnvironmentById(
      req.user.id,
      String(req.params.id)
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Environment retrieved successfully',
      data: { environment },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateEnvironment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const environment = await environmentService.updateEnvironment(
      req.user.id,
      String(req.params.id),
      req.body as UpdateEnvironmentInput
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Environment updated successfully',
      data: { environment },
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteEnvironment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    await environmentService.deleteEnvironment(req.user.id, String(req.params.id));

    sendSuccess(res, {
      statusCode: 200,
      message: 'Environment deleted successfully',
      data: null,
    });
  } catch (err) {
    next(err);
  }
}

export async function createVariable(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const variable = await environmentService.createVariable(
      req.user.id,
      String(req.params.environmentId),
      req.body as CreateVariableInput
    );

    sendSuccess(res, {
      statusCode: 201,
      message: 'Environment variable created successfully',
      data: { variable },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateVariable(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const variable = await environmentService.updateVariable(
      req.user.id,
      String(req.params.environmentId),
      String(req.params.variableId),
      req.body as UpdateVariableInput
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Environment variable updated successfully',
      data: { variable },
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteVariable(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    await environmentService.deleteVariable(
      req.user.id,
      String(req.params.environmentId),
      String(req.params.variableId)
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Environment variable deleted successfully',
      data: null,
    });
  } catch (err) {
    next(err);
  }
}

export async function getActiveEnvironment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const result = await environmentService.getActiveEnvironment(req.user.id);

    sendSuccess(res, {
      statusCode: 200,
      message: 'Active environment retrieved successfully',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function setActiveEnvironment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError('Authentication required', 401);
    const { environmentId } = req.body as SetActiveEnvironmentInput;
    const result = await environmentService.setActiveEnvironment(
      req.user.id,
      environmentId
    );

    sendSuccess(res, {
      statusCode: 200,
      message: 'Active environment updated successfully',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
