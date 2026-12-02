import { Router } from 'express';
import { z } from 'zod';
import { interpretCommand } from '../engine/intentService.js';
import { structuredIntentSchema, validateStructuredIntent } from '../engine/intentSchema.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';

const router = Router();
router.use(requireAuth);

const interpretRequestSchema = z.object({
  command: z.string().min(2).max(1000),
  previousCommand: z.string().optional(),
  previousIntent: structuredIntentSchema
    .extend({ provider: z.enum(['gemini', 'deterministic']).optional() })
    .nullable()
    .optional(),
});

router.post('/interpret', validateBody(interpretRequestSchema), async (req, res, next) => {
  try {
    const { command, previousCommand, previousIntent } = req.body as z.infer<
      typeof interpretRequestSchema
    >;

    const prev = previousIntent
      ? validateStructuredIntent(previousIntent, previousIntent.provider ?? 'deterministic')
      : null;

    const interpreted = await interpretCommand({
      command,
      previousCommand,
      previousIntent: prev,
    });

    res.json({
      success: true,
      data: interpreted,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
