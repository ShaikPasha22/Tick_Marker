import { asyncHandler } from '../utils/asyncHandler';
import { parse } from '../utils/validate';
import { createError } from '../middleware/errorHandler';
import { AssistantService, NOT_UNDERSTOOD } from '../services/assistant.service';
import { VoiceService } from '../services/voice.service';
import { commandSchema } from '../validators/assistant.validators';

// GET /api/assistant/status — lets the client show the assistant only when it's set up
export const getStatus = asyncHandler(async (_req, res) => {
  res.json({ enabled: AssistantService.enabled(), voice: VoiceService.enabled() });
});

// POST /api/assistant/transcribe — body is the raw recording (audio/webm, audio/mp4 …)
export const transcribe = asyncHandler(async (req, res) => {
  if (!VoiceService.enabled()) throw createError('Voice input is not set up', 503);
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw createError('No audio received', 400);
  const text = await VoiceService.transcribe(req.body, req.headers['content-type'] ?? 'audio/webm');
  if (text) {
    res.json({ text });
    return;
  }
  // Nothing recognisable was said: answer with the spoken "please repeat".
  const audio = await VoiceService.speak(NOT_UNDERSTOOD);
  res.json({ text: '', reply: NOT_UNDERSTOOD, audio: audio?.toString('base64') ?? null });
});

// POST /api/assistant/command — { text, history, speak } → { reply, actions, audio? }
export const command = asyncHandler(async (req, res) => {
  if (!AssistantService.enabled()) throw createError('The assistant is not set up', 503);
  const { text, history, speak } = parse(commandSchema, req.body);

  const { reply, actions } = await AssistantService.run(req.userId!, req.userTimezone ?? 'UTC', text, history);

  // The spoken reply is optional: if speech fails, the text is still shown.
  const audio = speak && VoiceService.enabled() ? await VoiceService.speak(reply) : null;
  res.json({ reply, actions, understood: reply !== NOT_UNDERSTOOD, audio: audio?.toString('base64') ?? null });
});
