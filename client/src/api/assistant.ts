import api from './axios';

export interface AssistantAction {
  type: 'habit_logged' | 'habit_created' | 'expense_added';
  label: string;
}

export interface AssistantReply {
  reply: string;
  actions: AssistantAction[];
  understood: boolean;
  audio: string | null; // base64 MP3 of the spoken reply
}

export interface AssistantTurn {
  role: 'user' | 'assistant';
  content: string;
}

export const assistantApi = {
  /** Whether the server has the assistant (and voice) configured. */
  status: () =>
    api.get<{ enabled: boolean; voice: boolean }>('/assistant/status').then((r) => r.data),

  /**
   * Send a recording. Returns what was said; when nothing was understood, text
   * is '' and reply/audio hold the spoken "please repeat".
   */
  transcribe: (audio: Blob) =>
    api
      .post<{ text: string; reply?: string; audio?: string | null }>('/assistant/transcribe', audio, {
        headers: { 'Content-Type': audio.type || 'audio/webm' },
      })
      .then((r) => r.data),

  command: (text: string, history: AssistantTurn[]) =>
    api.post<AssistantReply>('/assistant/command', { text, history, speak: true }).then((r) => r.data),
};
