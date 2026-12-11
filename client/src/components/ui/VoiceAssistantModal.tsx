import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Mic, X, Loader2, Check, AlertCircle, MessageSquare, Send } from 'lucide-react';
import { assistantApi, type AssistantAction, type AssistantTurn } from '../../api/assistant';
import { invalidateFinanceQueries } from '../../api/finance';
import { VoiceRecorder, type RecorderError } from '../../services/VoiceRecorder';
import { useCommandStore } from '../../store/useCommandStore';

type AssistantState = 'IDLE' | 'LISTENING' | 'HEARING' | 'THINKING' | 'REPLIED' | 'ERROR';

const IDLE_MESSAGE = 'Tap the mic and speak';
const RECORDER_ERRORS: Record<RecorderError, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it from the icon in the address bar, then try again.',
  'no-microphone': 'No microphone found. Check that one is connected.',
  'not-supported': "Voice input isn't supported in this browser. Type your command instead.",
  failed: "Couldn't start the microphone. Please try again, or type instead.",
};
const serverError = (err: any) =>
  err?.response?.data?.message || "Couldn't reach the assistant. Check your connection and try again.";

export default function VoiceAssistantModal() {
  const { isOpen, closeAssistant } = useCommandStore();
  const queryClient = useQueryClient();
  const { data: status } = useQuery({ queryKey: ['assistant-status'], queryFn: assistantApi.status, staleTime: Infinity });
  const canSpeak = !!status?.voice && VoiceRecorder.isSupported();

  const [state, setState] = useState<AssistantState>('IDLE');
  const [message, setMessage] = useState(IDLE_MESSAGE);
  const [heard, setHeard] = useState(''); // what the user said or typed
  const [typed, setTyped] = useState('');
  const [actions, setActions] = useState<AssistantAction[]>([]);
  const [history, setHistory] = useState<AssistantTurn[]>([]); // lets follow-up answers work

  const recorder = useRef(new VoiceRecorder());
  const player = useRef<HTMLAudioElement | null>(null);
  const session = useRef(0); // bumps on close, so late results from a closed session are ignored

  const stopAudio = () => {
    player.current?.pause();
    player.current = null;
    window.speechSynthesis?.cancel();
  };

  // Speak the reply: ElevenLabs audio when available, else the browser's own voice.
  const speak = (text: string, audio?: string | null) => {
    stopAudio();
    if (audio) {
      player.current = new Audio(`data:audio/mpeg;base64,${audio}`);
      player.current.play().catch(() => {}); // autoplay can be refused; the text is on screen
    } else if (window.speechSynthesis) {
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    }
  };

  useEffect(() => {
    if (isOpen) {
      setState('IDLE');
      setMessage(IDLE_MESSAGE);
      setHeard('');
      setTyped('');
      setActions([]);
      setHistory([]);
    } else {
      session.current++;
      recorder.current.stop();
      stopAudio();
    }
  }, [isOpen]);

  const runCommand = async (text: string) => {
    const mySession = session.current;
    setHeard(text);
    setState('THINKING');
    setMessage('Working on it…');
    try {
      const res = await assistantApi.command(text, history);
      if (mySession !== session.current) return;
      setMessage(res.reply);
      setActions(res.actions);
      setState(res.understood ? 'REPLIED' : 'ERROR');
      setHistory((h) => [...h, { role: 'user' as const, content: text }, { role: 'assistant' as const, content: res.reply }].slice(-10));
      speak(res.reply, res.audio);
      if (res.actions.length) {
        ['habits', 'completions', 'dashboard', 'goals'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
        invalidateFinanceQueries(queryClient);
      }
    } catch (err) {
      if (mySession !== session.current) return;
      setState('ERROR');
      setMessage(serverError(err));
    }
  };

  const startListening = async () => {
    const mySession = session.current;
    stopAudio();
    setActions([]);
    setHeard('');
    setState('LISTENING');
    setMessage('Listening…');
    try {
      const audio = await recorder.current.record();
      if (mySession !== session.current) return;
      if (!audio) {
        setState('ERROR');
        setMessage("I didn't hear anything. Tap the mic and try again.");
        return;
      }
      setState('HEARING');
      setMessage('One moment…');
      const result = await assistantApi.transcribe(audio);
      if (mySession !== session.current) return;
      if (!result.text) {
        setState('ERROR');
        setMessage(result.reply ?? "Sorry, I didn't catch that. Could you please repeat?");
        speak(result.reply ?? '', result.audio);
        return;
      }
      await runCommand(result.text);
    } catch (err) {
      if (mySession !== session.current) return;
      setState('ERROR');
      setMessage(typeof err === 'string' ? RECORDER_ERRORS[err as RecorderError] ?? RECORDER_ERRORS.failed : serverError(err));
    }
  };

  const handleMicClick = () => (state === 'LISTENING' ? recorder.current.stop() : startListening());

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text) return;
    setTyped('');
    runCommand(text);
  };

  if (!isOpen) return null;
  const busy = state === 'HEARING' || state === 'THINKING';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4 sm:p-0 bg-black/60 backdrop-blur-sm" id="voice-assistant">
        <motion.div
          initial={{ opacity: 0, y: 100, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 100, scale: 0.95 }}
          className="bg-white dark:bg-surface-900 w-full sm:max-w-md rounded-3xl shadow-2xl overflow-hidden flex flex-col items-center p-8 relative"
        >
          <button
            onClick={closeAssistant}
            aria-label="Close assistant"
            className="absolute top-4 right-4 p-2 text-surface-400 hover:text-surface-600 dark:hover:text-surface-200 bg-surface-100 dark:bg-surface-800 rounded-full transition-colors"
          >
            <X size={20} />
          </button>

          {/* Mic button — also shows the current state */}
          {canSpeak && (
            <div className="mb-8 mt-4 relative">
              {state === 'LISTENING' && (
                <>
                  <motion.div animate={{ scale: [1, 1.5, 1] }} transition={{ repeat: Infinity, duration: 1.5 }} className="absolute inset-0 bg-indigo-500/20 rounded-full" />
                  <motion.div animate={{ scale: [1, 1.2, 1] }} transition={{ repeat: Infinity, duration: 1.5, delay: 0.2 }} className="absolute inset-0 bg-indigo-500/40 rounded-full" />
                </>
              )}
              <button
                onClick={handleMicClick}
                disabled={busy}
                id="voice-assistant-mic"
                aria-label={state === 'LISTENING' ? 'Stop listening' : 'Start speaking'}
                className={`relative z-10 w-24 h-24 rounded-full flex items-center justify-center text-white shadow-xl transition-all ${
                  state === 'LISTENING' ? 'bg-indigo-500 shadow-indigo-500/50' :
                  busy ? 'bg-amber-500 shadow-amber-500/50' :
                  state === 'REPLIED' && actions.length ? 'bg-emerald-500 shadow-emerald-500/50' :
                  state === 'ERROR' ? 'bg-red-500 shadow-red-500/50' :
                  'bg-surface-800 dark:bg-surface-800 shadow-surface-900/20 hover:scale-105'
                }`}
              >
                {busy ? <Loader2 size={40} className="animate-spin" /> :
                 state === 'REPLIED' && actions.length ? <Check size={40} /> :
                 state === 'ERROR' ? <AlertCircle size={40} /> :
                 <Mic size={40} />}
              </button>
            </div>
          )}

          {/* Message, what was heard, and what was done */}
          <div className="text-center w-full max-w-[300px]" aria-live="polite">
            <h3 className="text-xl font-bold text-surface-900 dark:text-surface-50 mb-2" id="voice-assistant-message">{message}</h3>
            {heard && state !== 'LISTENING' && (
              <p className="text-surface-500 italic text-sm">“{heard}”</p>
            )}
            {actions.length > 0 && (
              <div className="flex flex-wrap justify-center gap-2 mt-3">
                {actions.map((a, i) => (
                  <span key={i} className="text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                    ✓ {a.label}
                  </span>
                ))}
              </div>
            )}
            {state === 'IDLE' && (
              <p className="text-xs text-surface-400 mt-1">Try “Spent 200 on chai” or “Mark meditation as done”.</p>
            )}
          </div>

          {/* Type instead */}
          <form onSubmit={handleTextSubmit} className="w-full relative mt-8">
            <MessageSquare className="absolute left-4 top-1/2 -translate-y-1/2 text-surface-400" size={18} />
            <input
              type="text"
              id="voice-assistant-input"
              placeholder={canSpeak ? 'Or type your command…' : 'Type your command…'}
              value={typed}
              disabled={busy || state === 'LISTENING'}
              onChange={(e) => setTyped(e.target.value)}
              className="w-full bg-surface-100 dark:bg-surface-800 text-surface-900 dark:text-surface-50 rounded-full py-4 pl-12 pr-16 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              aria-label="Send"
              disabled={!typed.trim() || busy}
              className="absolute right-2 top-1/2 -translate-y-1/2 bg-indigo-500 text-white p-2 rounded-full disabled:opacity-50"
            >
              <Send size={16} />
            </button>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
