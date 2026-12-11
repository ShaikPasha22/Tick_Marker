import { z } from 'zod';

const turn = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(1000),
});

export const commandSchema = z.object({
  text: z.string().trim().min(1, 'Say or type a command').max(500),
  history: z.array(turn).max(10).default([]), // earlier turns, for follow-up answers
  speak: z.boolean().default(true), // also return the reply as audio
});

export type AssistantTurn = z.infer<typeof turn>;
