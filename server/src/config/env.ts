import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

// Fallback in case Render environment uses MONGO_URL instead of MONGO_URI
if (!process.env.MONGO_URI && process.env.MONGO_URL) {
  process.env.MONGO_URI = process.env.MONGO_URL;
}

const envSchema = z.object({
  MONGO_URI: z.string().min(1, 'MONGO_URI is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  PORT: z.string().default('5000'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  EMAIL_HOST: z.string().default('smtp.gmail.com'),
  EMAIL_PORT: z.string().default('587'),
  EMAIL_USER: z.string().default(''),
  EMAIL_PASS: z.string().default(''),
  EMAIL_FROM: z.string().default('TickMark <noreply@tickmark.app>'),
  RESET_TOKEN_EXPIRY_MINS: z.string().default('60'),

  // Voice assistant — optional. Without OPENROUTER_API_KEY the assistant is off;
  // without ELEVENLABS_API_KEY it works by typing only (and replies aren't spoken).
  OPENROUTER_API_KEY: z.string().default(''),
  ASSISTANT_MODEL: z.string().default('openai/gpt-4o-mini'),
  ELEVENLABS_API_KEY: z.string().default(''),
  ELEVENLABS_VOICE_ID: z.string().default('JBFqnCBsd6RMkjVDRZzb'), // "George", usable on the free plan
  ELEVENLABS_TTS_MODEL: z.string().default('eleven_flash_v2_5'),
  ELEVENLABS_STT_MODEL: z.string().default('scribe_v2'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

// Render sets RENDER=true on every service. Treat any Render deploy as deployed even if
// NODE_ENV was left unset, so local-only behaviour (reset links in API responses, stack
// traces, the in-memory DB fallback) can never switch on in production.
export const isDeployed = env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
export const isLocalDev = env.NODE_ENV === 'development' && !isDeployed;
