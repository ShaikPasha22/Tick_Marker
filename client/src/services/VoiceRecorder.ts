/**
 * Records one spoken command from the microphone. Stops on its own after a
 * short pause once the user has spoken, or after MAX_MS (the speech service
 * accepts short clips only).
 */
const MAX_MS = 25_000;
const SILENCE_MS = 1_500; // pause length that ends the command
const NO_SPEECH_MS = 6_000; // give up if nothing is said at all
const SPEECH_LEVEL = 0.02; // RMS level that counts as speech

export type RecorderError = 'not-allowed' | 'no-microphone' | 'not-supported' | 'failed';

export class VoiceRecorder {
  private recorder?: MediaRecorder;
  private stream?: MediaStream;
  private audioContext?: AudioContext;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private frame = 0;
  private stoppedByUser = false;

  static isSupported(): boolean {
    return typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
  }

  /**
   * Starts recording. Resolves with the recording when it stops (null if no
   * speech was detected); rejects with a RecorderError.
   */
  async record(): Promise<Blob | null> {
    if (!VoiceRecorder.isSupported()) throw 'not-supported' as RecorderError;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err: any) {
      if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') throw 'not-allowed' as RecorderError;
      if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') throw 'no-microphone' as RecorderError;
      throw 'failed' as RecorderError;
    }

    const recorder = new MediaRecorder(this.stream);
    this.recorder = recorder;
    const chunks: Blob[] = [];
    let heardSpeech = false;

    const done = new Promise<Blob | null>((resolve) => {
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        this.cleanup();
        const keep = heardSpeech || this.stoppedByUser; // a manual stop keeps quiet speech too
        resolve(keep && chunks.length ? new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }) : null);
      };
    });

    // Watch the input level to detect when the user starts and stops talking.
    this.audioContext = new AudioContext();
    const analyser = this.audioContext.createAnalyser();
    analyser.fftSize = 1024;
    this.audioContext.createMediaStreamSource(this.stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let lastSound = Date.now();
    const watch = () => {
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((s, x) => s + x * x, 0) / samples.length);
      if (rms > SPEECH_LEVEL) { heardSpeech = true; lastSound = Date.now(); }
      if (heardSpeech && Date.now() - lastSound > SILENCE_MS) return this.finish();
      this.frame = requestAnimationFrame(watch);
    };
    this.frame = requestAnimationFrame(watch);

    this.stoppedByUser = false;
    this.timers.push(setTimeout(() => this.finish(), MAX_MS));
    this.timers.push(setTimeout(() => { if (!heardSpeech) this.finish(); }, NO_SPEECH_MS));
    recorder.start();
    return done;
  }

  /** The user tapped stop: end now and keep whatever was recorded. */
  stop() {
    this.stoppedByUser = true;
    this.finish();
  }

  private finish() {
    if (this.recorder?.state === 'recording') this.recorder.stop();
    else this.cleanup();
  }

  private cleanup() {
    cancelAnimationFrame(this.frame);
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.stream?.getTracks().forEach((t) => t.stop());
    this.audioContext?.close().catch(() => {});
    this.stream = undefined;
    this.audioContext = undefined;
  }
}
