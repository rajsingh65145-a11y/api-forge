import { Router } from 'express';
import * as collectionController from '../controllers/collection.controller';
import * as folderController from '../controllers/folder.controller';
import * as savedRequestController from '../controllers/savedRequest.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate';
import {
  collectionIdParamSchema,
  createCollectionSchema,
  updateCollectionSchema,
} from '../validators/collection.validator';
import {
  createFolderSchema,
  listFoldersSchema,
} from '../validators/folder.validator';
import {
  createSavedRequestSchema,
  listSavedRequestsSchema,
} from '../validators/savedRequest.validator';

const router = Router();

router.use(requireAuth);

// Collection CRUD
router.post('/', validate(createCollectionSchema), collectionController.createCollection);
router.get('/', collectionController.listCollections);
router.get('/:id', validate(collectionIdParamSchema), collectionController.getCollection);
router.patch('/:id', validate(updateCollectionSchema), collectionController.updateCollection);
router.delete('/:id', validate(collectionIdParamSchema), collectionController.deleteCollection);

// Nested folder routes under a collection
router.post(
  '/:collectionId/folders',
  validate(createFolderSchema),
  folderController.createFolder
);
router.get(
  '/:collectionId/folders',
  validate(listFoldersSchema),
  folderController.listFolders
);

// Nested saved request routes under a collection
router.post(
  '/:collectionId/requests',
  validate(createSavedRequestSchema),
  savedRequestController.createSavedRequest
);
router.get(
  '/:collectionId/requests',
  validate(listSavedRequestsSchema),
  savedRequestController.listSavedRequests
);

export default router;
