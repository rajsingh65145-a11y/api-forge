import { Router } from 'express';
import * as folderController from '../controllers/folder.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import {
  folderIdParamSchema,
  updateFolderSchema,
} from '../validators/folder.validator';

const router = Router();

router.use(requireAuth);

router.patch('/:id', validate(updateFolderSchema), folderController.updateFolder);
router.delete('/:id', validate(folderIdParamSchema), folderController.deleteFolder);

export default router;
