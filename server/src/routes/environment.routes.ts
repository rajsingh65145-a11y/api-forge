import { Router } from 'express';
import * as environmentController from '../controllers/environment.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import {
  createEnvironmentSchema,
  createVariableSchema,
  deleteVariableSchema,
  environmentIdParamSchema,
  setActiveEnvironmentSchema,
  updateEnvironmentSchema,
  updateVariableSchema,
} from '../validators/environment.validator';

const router = Router();

router.use(requireAuth);

// Active environment management (must be before /:id)
router.get('/active', environmentController.getActiveEnvironment);
router.patch(
  '/active',
  validate(setActiveEnvironmentSchema),
  environmentController.setActiveEnvironment
);

// Environment CRUD
router.post(
  '/',
  validate(createEnvironmentSchema),
  environmentController.createEnvironment
);
router.get('/', environmentController.listEnvironments);
router.get(
  '/:id',
  validate(environmentIdParamSchema),
  environmentController.getEnvironment
);
router.patch(
  '/:id',
  validate(updateEnvironmentSchema),
  environmentController.updateEnvironment
);
router.delete(
  '/:id',
  validate(environmentIdParamSchema),
  environmentController.deleteEnvironment
);

// Environment variables CRUD
router.post(
  '/:environmentId/variables',
  validate(createVariableSchema),
  environmentController.createVariable
);
router.patch(
  '/:environmentId/variables/:variableId',
  validate(updateVariableSchema),
  environmentController.updateVariable
);
router.delete(
  '/:environmentId/variables/:variableId',
  validate(deleteVariableSchema),
  environmentController.deleteVariable
);

export default router;
