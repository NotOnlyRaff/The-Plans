/**
 * Adattatore della base ritmica. THE BREAK (beat, campioni, sessioni di produzione) è sviluppato in parallelo:
 * finché non espone un contratto, THE CYPHER usa solo questo metronomo locale (Web Audio, nessun file) e un
 * riferimento testuale alla strumentale. Il giorno dell'integrazione basterà fornire un'altra `BeatSource`.
 */
export interface BeatSource {
  readonly label: string;
  start(options: { bpm: number; beatsPerBar: number; stepsPerBeat: number; onStep: (step: number) => void }): void;
  stop(): void;
}

export class Metronome implements BeatSource {
  readonly label = "Metronomo locale";
  private ctx: AudioContext | null = null;
  private timer: number | undefined;
  private next = 0;
  private step = 0;

  start({ bpm, beatsPerBar, stepsPerBeat, onStep }: { bpm: number; beatsPerBar: number; stepsPerBeat: number; onStep: (step: number) => void }) {
    this.stop();
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) throw new Error("Audio non disponibile in questo browser.");
    this.ctx = new Ctx();
    const stepDur = 60 / bpm / stepsPerBeat;
    const total = beatsPerBar * stepsPerBeat;
    this.next = this.ctx.currentTime + 0.08;
    this.step = 0;
    // scheduler con anticipo: i click restano a tempo anche se il thread principale rallenta
    const schedule = () => {
      const ctx = this.ctx;
      if (!ctx) return;
      while (this.next < ctx.currentTime + 0.12) {
        const inBar = this.step % total;
        if (inBar % stepsPerBeat === 0) this.click(this.next, inBar === 0);
        const at = this.step;
        const delay = Math.max(0, (this.next - ctx.currentTime) * 1000);
        window.setTimeout(() => onStep(at), delay);
        this.next += stepDur;
        this.step += 1;
      }
    };
    schedule();
    this.timer = window.setInterval(schedule, 25);
  }

  private click(at: number, accent: boolean) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = accent ? 1500 : 1000;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, at + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.06);
  }

  stop() {
    window.clearInterval(this.timer);
    this.timer = undefined;
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}
