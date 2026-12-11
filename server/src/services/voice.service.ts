import { env } from '../config/env';
import { createError } from '../middleware/errorHandler';

/**
 * Speech-to-text and text-to-speech through ElevenLabs. This is the only file
 * that knows about the provider, so switching (e.g. to Sarvam) means replacing it.
 */
const BASE_URL = 'https://api.elevenlabs.io/v1';
const FREE_PLAN_VOICE = 'JBFqnCBsd6RMkjVDRZzb'; // "George": a default voice the free plan can use

const AUDIO_EXTENSIONS: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
};

export class VoiceService {
  static enabled(): boolean {
    return Boolean(env.ELEVENLABS_API_KEY);
  }

  /** Turn a short recording into text. Returns '' when nothing was said. */
  static async transcribe(audio: Buffer, mimeType: string): Promise<string> {
    const type = mimeType.split(';')[0];
    const form = new FormData();
    form.append('model_id', env.ELEVENLABS_STT_MODEL);
    form.append('file', new Blob([audio], { type }), `command.${AUDIO_EXTENSIONS[type] ?? 'webm'}`);

    const res = await fetch(`${BASE_URL}/speech-to-text`, {
      method: 'POST',
      headers: { 'xi-api-key': env.ELEVENLABS_API_KEY },
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      console.error(`⚠️  ElevenLabs speech-to-text failed: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
      throw createError("Couldn't understand the recording. Please try again or type instead.", 502);
    }
    const data = (await res.json()) as { text?: string };
    return (data.text ?? '').trim();
  }

  /**
   * Speak a reply as MP3. Returns null if speech isn't available, so the caller
   * can still show the text. Falls back to a free-plan voice when the chosen
   * voice needs a paid plan.
   */
  static async speak(text: string): Promise<Buffer | null> {
    const voices = [...new Set([env.ELEVENLABS_VOICE_ID, FREE_PLAN_VOICE])];

    for (const voice of voices) {
      const res = await fetch(`${BASE_URL}/text-to-speech/${voice}?output_format=mp3_44100_64`, {
        method: 'POST',
        headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, model_id: env.ELEVENLABS_TTS_MODEL }),
        signal: AbortSignal.timeout(20_000),
      }).catch(() => null);

      if (res?.ok) return Buffer.from(await res.arrayBuffer());

      const detail = res ? (await res.text()).slice(0, 200) : 'no response';
      if (res?.status === 402 && voice !== FREE_PLAN_VOICE) {
        console.warn(`⚠️  ElevenLabs voice ${voice} needs a paid plan; using the free default voice instead.`);
        continue;
      }
      console.error(`⚠️  ElevenLabs text-to-speech failed (${res?.status ?? 'network'}): ${detail}`);
      return null;
    }
    return null;
  }
}
