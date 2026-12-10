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
