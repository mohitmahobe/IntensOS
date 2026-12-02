import { z } from 'zod';
import { getRegisteredAction } from './actionRegistry.js';
import { ActionRegistryError, ValidationError } from '../utils/errors.js';

export const plannedActionSchema = z.object({
  actionId: z.string().min(1),
  title: z.string().optional(),
  description: z.string().optional(),
  parameters: z.record(z.unknown()).default({}),
  dependsOn: z.array(z.number().int().min(0)).optional().default([]),
});

export const structuredIntentSchema = z.object({
  intent: z.string().min(1),
  confidence: z.number().min(0).max(1),
  entities: z.record(z.unknown()).default({}),
  actions: z.array(plannedActionSchema).default([]),
  requiresConfirmation: z.boolean().default(false),
  requiresClarification: z.boolean().default(false),
  clarificationQuestion: z.string().nullable().optional().default(null),
  clarificationOptions: z.array(z.string()).optional().default([]),
  reasoning: z.string().optional().default(''),
});

export type StructuredIntent = z.infer<typeof structuredIntentSchema> & {
  provider: 'gemini' | 'deterministic';
};

export function validateStructuredIntent(
  raw: unknown,
  provider: 'gemini' | 'deterministic'
): StructuredIntent {
  const parsed = structuredIntentSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError(
      'AI / intent output failed structured schema validation.',
      parsed.error.flatten().fieldErrors,
      'Ensure the command maps to valid IntentOS intent fields.'
    );
  }

  const data = parsed.data;

  // Reject any unregistered or hallucinated actionId immediately
  for (const action of data.actions) {
    const def = getRegisteredAction(action.actionId);
    if (!def) {
      throw new ActionRegistryError(
        `Rejected unregistered action '${action.actionId}'. AI cannot execute arbitrary or unknown operations.`,
        { actionId: action.actionId },
        'Rephrase your request to target supported Product, Transaction, or Report operations.'
      );
    }

    const paramValidation = def.parameterSchema.safeParse(action.parameters ?? {});
    if (!paramValidation.success) {
      throw new ValidationError(
        `Action '${action.actionId}' received invalid parameters.`,
        paramValidation.error.flatten().fieldErrors
      );
    }
  }

  const computedConfirmation =
    data.requiresConfirmation ||
    data.actions.some((a) => getRegisteredAction(a.actionId)?.requiresConfirmation);

  return {
    ...data,
    requiresConfirmation: Boolean(computedConfirmation),
    provider,
  };
}
