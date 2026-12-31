import { Router } from 'express';
import { executeRequest } from '../controllers/request.controller';
import * as savedRequestController from '../controllers/savedRequest.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { executionRateLimiter } from '../middleware/rateLimiter';
import { validate } from '../middleware/validate';
import { executeRequestSchema } from '../validators/request.validator';
import {
  savedRequestIdParamSchema,
  updateSavedRequestSchema,
} from '../validators/savedRequest.validator';

const router = Router();

router.use(requireAuth);

// Phase 2: Server-side execution engine
router.post(
  '/execute',
  executionRateLimiter,
  validate(executeRequestSchema),
  executeRequest
);

// Phase 3: Saved request management
router.get('/:id', validate(savedRequestIdParamSchema), savedRequestController.getSavedRequest);
router.patch('/:id', validate(updateSavedRequestSchema), savedRequestController.updateSavedRequest);
router.delete('/:id', validate(savedRequestIdParamSchema), savedRequestController.deleteSavedRequest);
router.post(
  '/:id/duplicate',
  validate(savedRequestIdParamSchema),
  savedRequestController.duplicateSavedRequest
);

export default router;
