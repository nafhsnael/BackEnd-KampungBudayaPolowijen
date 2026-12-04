import { Router } from 'express';
import { reviewController } from '../controllers/review.controller';
import { ReviewSchema } from '../dtos/review.dto';
import { authMiddleware } from '../middlewares/auth.middleware';
import { validateBody } from '../middlewares/validate.middleware';

const router = Router();

router.get('/summary', reviewController.summary);
router.get('/', reviewController.list);
router.get('/me', authMiddleware, reviewController.getMine);
router.post('/', authMiddleware, validateBody(ReviewSchema), reviewController.create);
router.put('/:id', authMiddleware, validateBody(ReviewSchema), reviewController.update);
router.delete('/:id', authMiddleware, reviewController.delete);

export default router;
