import { Router } from 'express';
import { packageController } from '../controllers/package.controller';
import { routineScheduleController } from '../controllers/routine-schedule.controller';

const router = Router();

router.get('/packages', packageController.listPublic);
router.get('/routine-schedules', routineScheduleController.list);

export default router;
