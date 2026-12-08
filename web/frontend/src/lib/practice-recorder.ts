import type { EngineEvent, TilawaSession } from '@tilawa/core';
import type { Microphone, PreparedMicrophone, Tilawa } from '@tilawa/core/web';
import { prepareMic } from './mic';
import type { QuranRange } from './practice-navigation';

export type PracticePhase = 'ready' | 'loading' | 'listening' | 'paused' | 'ending';
export interface RecorderCallbacks {
  phase(phase: PracticePhase): void;
  event(event: EngineEvent): void;
  started(session: TilawaSession): void;
  progress(text: string): void;
  level(db: number): void;
  error(error: unknown): void;
}
/** Owns one engine and at most one live take. Pausing suspends capture, not the session. */
export class PracticeRecorder {
  phase: PracticePhase = 'ready';
  private engine: Tilawa | null = null;
  private session: TilawaSession | null = null;
  private mic: Microphone | null = null;
  private prepared: PreparedMicrophone | null = null;
  private callbacks: RecorderCallbacks;
  private pausePending = false;
  constructor(callbacks: RecorderCallbacks) { this.callbacks = callbacks; }
  get active() { return this.phase !== 'ready'; }
  private setPhase(phase: PracticePhase) { this.phase = phase; this.callbacks.phase(phase); }
  async start(range: QuranRange) {
    if (this.active) return;
    this.setPhase('loading');
    try {
      this.prepared = prepareMic();
      const { createTilawa } = await import('@tilawa/core/web');
      this.engine ??= await createTilawa({
        assetBase: new URL(import.meta.env.VITE_TILAWA_ASSET_BASE ?? '/v2/', location.href).href,
        tier: 'auto',
        onProgress: p => this.callbacks.progress(`Preparing ${p.stage} · ${Math.round(p.fraction * 100)}%`),
      });
      const policy = { confirm: { after: 'next-word' as const } };
      this.session = range.from.surah === range.to.surah
        ? this.engine.startMemorization({ surah: range.from.surah, fromAyah: range.from.ayah, toAyah: range.to.ayah }, policy)
        : this.engine.startFreeRecitation(policy);
      this.callbacks.started(this.session);
      this.session.subscribe(event => this.callbacks.event(event));
      this.mic = await this.engine.listen(this.session, {
        ...(this.prepared ? { prepared: this.prepared } : {}),
        onLevel: db => { if (this.phase === 'listening') this.callbacks.level(db); },
        onError: error => this.callbacks.error(error),
      });
      this.setPhase('listening');
    } catch (error) {
      this.prepared?.release(); this.prepared = null;
      this.session?.dispose(); this.session = null; this.mic = null;
      this.setPhase('ready');
      throw error;
    }
  }
  async togglePause() {
    if (this.pausePending || !this.prepared || !['listening', 'paused'].includes(this.phase)) return;
    this.pausePending = true;
    const resume = this.phase === 'paused';
    try {
      const stream = await this.prepared.stream;
      if (resume) {
        await this.prepared.context.resume();
        stream.getAudioTracks().forEach(track => { track.enabled = true; });
      } else {
        await this.prepared.context.suspend();
        stream.getAudioTracks().forEach(track => { track.enabled = false; });
      }
      this.setPhase(resume ? 'listening' : 'paused');
    } finally { this.pausePending = false; }
  }
  async stop(): Promise<boolean> {
    if (!this.session || this.phase === 'ending' || this.phase === 'loading' || this.pausePending) return false;
    this.setPhase('ending');
    try { await this.mic?.stop(); return true; }
    finally {
      this.session.dispose(); this.session = null; this.mic = null;
      this.prepared = null; this.setPhase('ready');
    }
  }
}
