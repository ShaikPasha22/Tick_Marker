import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate, AuthRequest } from '../middleware/auth';
import { getStatus, transcribe, command } from '../controllers/assistant.controller';

const router = Router();

router.use(authenticate);

// Every command costs money (speech, model and voice), so cap it per user. A spoken
// command uses two requests (transcribe + command), so this allows ~60 an hour.
const perUserLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 120,
  keyGenerator: (req) => (req as AuthRequest).userId ?? 'anonymous',
  message: { message: "You've used the assistant a lot this hour — please try again a bit later." },
});

router.get('/status', getStatus);
router.post('/transcribe', perUserLimit, express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '5mb' }), transcribe);
router.post('/command', perUserLimit, command);

export default router;
