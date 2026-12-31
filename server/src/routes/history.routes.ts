import { Router } from 'express';
import * as historyController from '../controllers/history.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import {
  historyIdParamSchema,
  listHistorySchema,
} from '../validators/history.validator';

const router = Router();

router.use(requireAuth);

// Must be before /:id so "stats" is not matched as an ID
router.get('/stats', historyController.getHistoryStats);

router.get('/', validate(listHistorySchema), historyController.listHistory);
router.get('/:id', validate(historyIdParamSchema), historyController.getHistoryEntry);
router.delete('/:id', validate(historyIdParamSchema), historyController.deleteHistoryEntry);
router.delete('/', historyController.clearHistory);

export default router;
