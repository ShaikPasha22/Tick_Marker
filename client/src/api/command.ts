import api from './axios';

// The voice assistant is a separate Python service (agent/). Set VITE_AGENT_URL in
// Vercel once it's deployed; in local dev it defaults to the uvicorn server.
// Unset in production → the assistant is hidden and no request (or token) is sent.
const AGENT_URL: string =
  import.meta.env.VITE_AGENT_URL || (import.meta.env.DEV ? 'http://localhost:8000' : '');

export const isAgentAvailable = Boolean(AGENT_URL);

export interface CommandResponse {
  status: 'success' | 'needs_input' | 'needs_confirmation' | 'cancelled' | 'error';
  message: string;
  action?: string;
  requires_input: boolean;
  requires_confirmation: boolean;
  missing_fields: string[];
  data?: any;
}

export const commandApi = {
  processCommand: async (text: string, context?: any, history?: {role: string, content: string}[]): Promise<CommandResponse> => {
    if (!isAgentAvailable) throw new Error('The voice assistant is not configured.');

    // Generate a simple session ID if one doesn't exist for the current conversation
    let sessionId = sessionStorage.getItem('agent_session_id');
    if (!sessionId) {
      sessionId = Math.random().toString(36).substring(7);
      sessionStorage.setItem('agent_session_id', sessionId);
    }

    const response = await api.post<CommandResponse>(`${AGENT_URL.replace(/\/$/, '')}/agent/command`, {
      text,
      context,
      history,
      session_id: sessionId
    });
    return response.data;
  },
};
