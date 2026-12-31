import { Router } from 'express';
import authRoutes from './auth.routes';
import collectionRoutes from './collection.routes';
import environmentRoutes from './environment.routes';
import folderRoutes from './folder.routes';
import healthRoutes from './health.routes';
import historyRoutes from './history.routes';
import requestRoutes from './request.routes';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/collections', collectionRoutes);
router.use('/environments', environmentRoutes);
router.use('/folders', folderRoutes);
router.use('/history', historyRoutes);
router.use('/requests', requestRoutes);

export default router;
