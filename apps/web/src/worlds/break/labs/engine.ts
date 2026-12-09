import { clamp, frequency, stepSeconds, swingOffset } from "./music";

export const initialVolume = 0.24;
export type Drum = "kick" | "snare" | "clap" | "hat" | "perc";
export const drums: readonly Drum[] = ["kick", "snare", "clap", "hat", "perc"];
export type Kit = "dry" | "warm";

export interface Synth {
  shape: OscillatorType;
  cutoff: number;
  q: number;
  gain: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  lfo: number;
  depth: number;
}
export const defaultSynth: Synth = { shape: "triangle", cutoff: 5600, q: 0.707, gain: 0.8, attack: 0.012, decay: 0.2, sustain: 0.55, release: 0.13, lfo: 4, depth: 0 };

type Voice = { source: AudioScheduledSourceNode; nodes: AudioNode[]; envelope: GainNode; start: number; release: number; end: number };
type Patch = { input: AudioNode; nodes: AudioNode[]; tail: number };
export type EffectMode = "eq" | "compressor" | "delay" | "reverb" | "saturation";
export interface Effects {
  mode: EffectMode;
  frequency: number;
  gain: number;
  q: number;
  threshold: number;
  ratio: number;
  attack: number;
  release: number;
  knee: number;
  makeup: number;
  time: number;
  feedback: number;
  mix: number;
  decay: number;
  drive: number;
}
export const defaultEffects: Effects = { mode: "eq", frequency: 850, gain: -5, q: 1.1, threshold: -26, ratio: 4,
  attack: 0.014, release: 0.17, knee: 18, makeup: 0, time: 0.22, feedback: 0.34, mix: 0.4, decay: 1.6, drive: 2.5 };

interface ToneOptions { at?: number; duration?: number; velocity?: number; synth?: Synth; patch?: Patch }
export interface RhythmClock {
  bpm: number;
  division: number;
  steps: number;
  swing: number;
  microMs: number;
  loop: boolean;
}

export class MusicAudio {
  private ctx?: AudioContext;
  private bus?: GainNode;
  private limit?: DynamicsCompressorNode;
  private analysis?: AnalyserNode;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private pausedAt = 0;
  private currentStep = 0;
  private timer?: number;
  private volume = initialVolume;
  private muted = false;
  private voices = new Set<Voice>();
  private held = new Map<string, Voice>();
  private cancellers = new Set<() => void>();
  private listeners = new Set<() => void>();
  private stopListeners = new Set<() => void>();
  private playbackEpoch = 0;
  private audioState = "spento";

  public readonly subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };

  public readonly status = () => this.audioState;

  onStop(listener: () => void) {
    this.stopListeners.add(listener);
    return () => { this.stopListeners.delete(listener); };
  }

  private updateState() {
    this.audioState = this.ctx?.state ?? "spento";
    this.listeners.forEach((fn) => fn());
  }

  get context() { return this.ctx; }
  get analyser() { return this.analysis; }
  get gainReduction() { return this.limit?.reduction ?? 0; }

  private init() {
    if (this.ctx && this.ctx.state !== "closed") return this.ctx;
    if (typeof AudioContext !== "function") throw new Error("Web Audio non è disponibile in questo browser.");
    const ctx = new AudioContext();
    const bus = ctx.createGain();
    bus.gain.value = 0.72;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -12;
    limit.knee.value = 3;
    limit.ratio.value = 16;
    limit.attack.value = 0.003;
    limit.release.value = 0.16;
    const analysis = ctx.createAnalyser();
    analysis.fftSize = 2048;
    analysis.smoothingTimeConstant = 0.72;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;
    bus.connect(limit);
    limit.connect(analysis);
    analysis.connect(master);
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.bus = bus;
    this.limit = limit;
    this.master = master;
    this.analysis = analysis;
    ctx.addEventListener("statechange", this.onState);
    this.updateState();
    return ctx;
  }

  private readonly onState = () => { this.updateState(); };

  /** Call only from an explicit UI gesture; opening the world creates no context. */
  async activate() {
    const ctx = this.init();
    if (ctx.state !== "running") await ctx.resume();
    if (ctx !== this.ctx || ctx.state !== "running") throw new Error("Audio sospeso dal browser. Premi di nuovo il controllo di ascolto.");
    return ctx;
  }

  setOutput(volume: number, mute: boolean) {
    this.volume = clamp(volume, 0, 0.7);
    this.muted = mute;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(mute ? 0 : this.volume, this.ctx.currentTime, 0.008);
  }

  async decode(bytes: ArrayBuffer) {
    const buffer = await this.init().decodeAudioData(bytes);
    if (!Number.isFinite(buffer.duration) || buffer.duration <= 0 || buffer.duration > 120 || buffer.numberOfChannels > 2) {
      throw new Error("Usa audio mono o stereo di durata massima 2 minuti.");
    }
    return buffer;
  }

  /** Prevent a delayed resume from starting audio after Stop, tab switch or unmount. */
  async action(run: (ctx: AudioContext) => void) {
    const epoch = this.playbackEpoch;
    const ctx = await this.activate();
    if (epoch === this.playbackEpoch) run(ctx);
  }

  private track(source: AudioScheduledSourceNode, envelope: GainNode, nodes: AudioNode[], start: number, release: number) {
    if (this.voices.size >= 24) {
      const oldest = this.voices.values().next().value;
      if (oldest) this.stopVoice(oldest, true);
    }
    const voice = { source, envelope, nodes: [source, envelope, ...nodes], start, release, end: Infinity };
    this.voices.add(voice);
    source.onended = () => { this.dispose(voice); };
    return voice;
  }

  private dispose(voice: Voice) {
    this.voices.delete(voice);
    voice.source.onended = null;
    voice.nodes.forEach((node) => node.disconnect());
    for (const [key, active] of this.held) if (active === voice) this.held.delete(key);
  }

  private stopVoice(voice: Voice, immediate: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.voices.has(voice)) return;
    if (voice.start > ctx.currentTime || immediate) {
      voice.source.stop(ctx.currentTime);
      this.dispose(voice);
      return;
    }
    const now = ctx.currentTime;
    voice.envelope.gain.cancelAndHoldAtTime(now);
    voice.envelope.gain.setTargetAtTime(0.0001, now, voice.release / 3);
    const end = Math.min(now + voice.release + 0.016, voice.end);
    if (end > now) voice.source.stop(end);
    voice.end = end;
  }

  private tone(note: number, options: ToneOptions = {}) {
    const ctx = this.ctx;
    if (!ctx || !this.bus || ctx.state !== "running") return;
    const synth = options.synth ?? defaultSynth;
    const time = Math.max(ctx.currentTime, options.at ?? ctx.currentTime);
    const pitch = frequency(clamp(note, 12, 108));
    const osc = ctx.createOscillator(), envelope = ctx.createGain(), filter = ctx.createBiquadFilter();
    const max = 0.12 * clamp(options.velocity ?? 0.75, 0.02, 1) * clamp(synth.gain, 0.05, 1) / Math.max(1, synth.q / 2);
    const attack = clamp(synth.attack, 0.004, 0.9), decay = clamp(synth.decay, 0.008, 1.5);
    const release = clamp(synth.release, 0.015, 1.5);
    const sustain = Math.max(0.00012, max * clamp(synth.sustain, 0, 1));
    osc.type = synth.shape;
    osc.frequency.value = pitch;
    filter.type = "lowpass";
    filter.frequency.value = clamp(synth.cutoff, 45, ctx.sampleRate / 2 - 200);
    filter.Q.value = clamp(synth.q, 0, 12);
    osc.connect(filter);
    filter.connect(envelope);
    envelope.connect(options.patch?.input ?? this.bus);
    envelope.gain.setValueAtTime(0.0001, time);
    envelope.gain.linearRampToValueAtTime(Math.max(0.00013, max), time + attack);
    envelope.gain.exponentialRampToValueAtTime(sustain, time + attack + decay);

    const nodes: AudioNode[] = [filter];
    if (synth.depth > 0) {
      const lfo = ctx.createOscillator(), amount = ctx.createGain();
      lfo.frequency.value = clamp(synth.lfo, 0.2, 20);
      amount.gain.value = clamp(synth.depth, 0, 100);
      lfo.connect(amount);
      amount.connect(osc.detune);
      lfo.start(time);
      nodes.push(amount, lfo);
      const disconnect = lfo.disconnect.bind(lfo);
      lfo.disconnect = (() => { lfo.stop(); disconnect(); }) as typeof lfo.disconnect;
    }
    const voice = this.track(osc, envelope, nodes, time, release);
    osc.start(time);
    const duration = options.duration;
    const safeDuration = duration === undefined ? 14 : clamp(duration, 0.045, 4);
    const off = time + safeDuration;
    const peak = Math.max(0.00013, max);
    const estimated = safeDuration < attack ? 0.0001 + (peak - 0.0001) * safeDuration / attack
      : safeDuration < attack + decay ? peak * (sustain / peak) ** ((safeDuration - attack) / decay)
        : sustain;
    envelope.gain.cancelScheduledValues(off);
    if (safeDuration < attack) envelope.gain.linearRampToValueAtTime(estimated, off);
    else if (safeDuration < attack + decay) envelope.gain.exponentialRampToValueAtTime(estimated, off);
    else envelope.gain.setValueAtTime(estimated, off);
    envelope.gain.setTargetAtTime(0.0001, off, release / 3);
    voice.end = off + release + 0.016;
    osc.stop(voice.end);
    return voice;
  }

  note(note: number, options?: ToneOptions) { this.tone(note, options); }

  press(key: string, note: number, velocity = 0.8, synth?: Synth) {
    this.release(key);
    const voice = this.tone(note, { velocity, synth });
    if (voice) this.held.set(key, voice);
  }

  release(key: string) {
    const voice = this.held.get(key);
    if (voice) {
      this.stopVoice(voice, false);
      this.held.delete(key);
    }
  }

  releaseAll() {
    for (const voice of this.held.values()) this.stopVoice(voice, false);
    this.held.clear();
  }

  private hiss(ctx: AudioContext) {
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const buffer = this.noise.getChannelData(0);
      let random = 4659;
      for (let n = 0; n < buffer.length; n++) {
        random = (1664525 * random + 1013904223) >>> 0;
        buffer[n] = random / 2147483648 - 1;
      }
    }
    return this.noise;
  }

  drum(instrument: Drum, when: number, velocity = 0.8, kit: Kit = "dry", patch?: Patch) {
    const ctx = this.ctx;
    if (!ctx || !this.bus || ctx.state !== "running") return;
    const at = Math.max(when, ctx.currentTime), gain = clamp(velocity, 0.05, 1);
    const warm = kit === "warm";
    const length = instrument === "kick" ? (warm ? 0.28 : 0.17) : instrument === "hat" ? 0.086 : 0.19;
    const envelope = ctx.createGain();
    envelope.connect(patch?.input ?? this.bus);
    const volume = instrument === "kick" ? 0.25 : 0.14;
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.linearRampToValueAtTime(volume * gain, at + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
    const nodes: AudioNode[] = [];
    let source: AudioScheduledSourceNode;
    if (instrument === "kick" || instrument === "perc") {
      const oscillator = ctx.createOscillator();
      oscillator.type = instrument === "kick" ? "sine" : "triangle";
      oscillator.frequency.setValueAtTime(instrument === "kick" ? (warm ? 108 : 145) : 360, at);
      oscillator.frequency.exponentialRampToValueAtTime(instrument === "kick" ? 42 : 130, at + length * 0.8);
      oscillator.connect(envelope);
      source = oscillator;
    } else {
      const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
      noise.buffer = this.hiss(ctx);
      filter.type = instrument === "hat" ? "highpass" : "bandpass";
      filter.frequency.value = instrument === "hat" ? 7100 : instrument === "snare" ? (warm ? 1200 : 1850) : 1450;
      filter.Q.value = instrument === "clap" ? 1.8 : 0.65;
      if (instrument === "clap") {
        envelope.gain.cancelScheduledValues(at + 0.005);
        for (const burst of [0.018, 0.031, 0.049]) {
          envelope.gain.setValueAtTime(0.006, at + burst - 0.004);
          envelope.gain.linearRampToValueAtTime(volume * gain * 0.85, at + burst);
        }
        envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
      }
      noise.connect(filter);
      filter.connect(envelope);
      nodes.push(filter);
      source = noise;
    }
    this.track(source, envelope, nodes, at, 0.03);
    source.start(at);
    source.stop(at + length + 0.006);
  }

  click(at: number, accent: boolean, amount = 0.7) {
    this.note(accent ? 86 : 76, { at, duration: 0.048, velocity: amount, synth: { ...defaultSynth, shape: "sine", attack: 0.005, decay: 0.019, sustain: 0.2, release: 0.022 } });
  }

  sample(buffer: AudioBuffer, from: number, to: number, options: { semitones: number; gain: number; fadeIn: number; fadeOut: number; loop: boolean }) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || !this.bus) return null;
    const safeStart = clamp(from, 0, Math.max(0, buffer.duration - 0.012));
    const safeEnd = clamp(to, safeStart + 0.01, buffer.duration);
    const now = ctx.currentTime, rate = 2 ** (clamp(options.semitones, -24, 24) / 12);
    const duration = (safeEnd - safeStart) / rate;
    const fadeIn = clamp(options.fadeIn, 0.004, Math.max(0.004, duration / 3));
    const fadeOut = clamp(options.fadeOut, 0.004, Math.max(0.004, duration / 3));
    const volume = 0.32 * clamp(options.gain, 0.01, 1.25);
    const source = ctx.createBufferSource(), envelope = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.loop = options.loop;
    source.loopStart = safeStart;
    source.loopEnd = safeEnd;
    source.connect(envelope);
    envelope.connect(this.bus);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.linearRampToValueAtTime(volume, now + fadeIn);
    if (!options.loop) {
      envelope.gain.setValueAtTime(volume, now + duration - fadeOut);
      envelope.gain.linearRampToValueAtTime(0.0001, now + duration);
    }
    const voice = this.track(source, envelope, [], now, 0.035);
    if (options.loop) source.start(now, safeStart);
    else {
      source.start(now, safeStart, safeEnd - safeStart);
      voice.end = now + duration;
    }
    return { started: now, duration, stop: () => this.stopVoice(voice, true) };
  }

  makePatch(options: Effects): Patch {
    const ctx = this.ctx!, bus = this.bus!;
    const make = (...nodes: AudioNode[]) => {
      for (let index = 1; index < nodes.length; index++) nodes[index - 1]!.connect(nodes[index]!);
      nodes.at(-1)!.connect(bus);
      return { input: nodes[0]!, nodes, tail: 0 };
    };
    if (options.mode === "eq") {
      const filter = ctx.createBiquadFilter();
      filter.type = "peaking";
      filter.frequency.value = options.frequency;
      filter.gain.value = options.gain;
      filter.Q.value = options.q;
      return make(filter);
    }
    if (options.mode === "compressor") {
      const compressor = ctx.createDynamicsCompressor(), makeup = ctx.createGain();
      compressor.threshold.value = options.threshold;
      compressor.ratio.value = options.ratio;
      compressor.attack.value = options.attack;
      compressor.release.value = options.release;
      compressor.knee.value = options.knee;
      makeup.gain.value = 10 ** (clamp(options.makeup, -12, 6) / 20);
      return make(compressor, makeup);
    }
    if (options.mode === "saturation") {
      const shaper = ctx.createWaveShaper();
      shaper.oversample = "2x";
      shaper.curve = Float32Array.from({ length: 1024 }, (_item, n) => Math.tanh((n / 511.5 - 1) * options.drive) / Math.tanh(options.drive));
      const trim = ctx.createGain();
      trim.gain.value = 0.8 / Math.sqrt(options.drive);
      return make(shaper, trim);
    }
    const input = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
    dry.gain.value = 1 - options.mix;
    wet.gain.value = options.mix;
    input.connect(dry);
    dry.connect(bus);
    wet.connect(bus);
    if (options.mode === "delay") {
      const delay = ctx.createDelay(1.2), feedback = ctx.createGain();
      delay.delayTime.value = clamp(options.time, 0.025, 1);
      feedback.gain.value = clamp(options.feedback, 0, 0.6);
      input.connect(delay);
      delay.connect(wet);
      delay.connect(feedback);
      feedback.connect(delay);
      return { input, nodes: [input, dry, wet, delay, feedback], tail: 3.5 };
    }
    const reverb = ctx.createConvolver();
    const duration = clamp(options.decay, 0.2, 3);
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    const source = this.hiss(ctx).getChannelData(0);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let index = 0; index < length; index++) data[index] = source[(index + channel * 23119) % source.length]! * (1 - index / length) ** 3;
    }
    reverb.buffer = impulse;
    input.connect(reverb);
    reverb.connect(wet);
    return { input, nodes: [input, dry, wet, reverb], tail: duration };
  }

  testSignal(source: "notes" | "drums", effects?: Effects) {
    const at = this.ctx!.currentTime + 0.03;
    const patch = effects ? this.makePatch(effects) : undefined;
    if (source === "drums") {
      for (let beat = 0; beat < 8; beat++) {
        this.drum(beat % 2 ? "snare" : "kick", at + 0.24 * beat, beat % 3 ? 0.55 : 1, "dry", patch);
        this.drum("hat", at + 0.24 * beat + 0.12, 0.43, "dry", patch);
      }
    } else {
      [48, 60, 67, 76, 48, 63, 70, 79].forEach((midi, step) => {
        this.note(midi, { at: at + 0.23 * step, duration: 0.22, velocity: 0.82, synth: { ...defaultSynth, shape: "sawtooth" }, patch });
      });
    }
    if (patch) {
      const cancel = () => { window.clearTimeout(id); patch.nodes.forEach((node) => node.disconnect()); this.cancellers.delete(cancel); };
      const id = window.setTimeout(cancel, (2.4 + patch.tail) * 1000);
      this.cancellers.add(cancel);
    }
  }

  startRhythm(config: () => RhythmClock, play: (step: number, time: number) => void, finish: () => void, resume = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.pauseRhythm();
    let index = resume ? this.pausedAt : 0;
    let next = ctx.currentTime + 0.075;
    let finishAt = Infinity;
    const tick = () => {
      const setup = config();
      const seconds = stepSeconds(setup.bpm, setup.division);
      if (ctx.currentTime >= finishAt) { this.stopTransport(); finish(); return; }
      // When the scheduler wakes after blocks, drop missed steps; never replay a burst immediately.
      if (next < ctx.currentTime - seconds) {
        const skipped = Math.ceil((ctx.currentTime - next) / seconds);
        index += skipped;
        next += skipped * seconds;
      }
      while (next < ctx.currentTime + 0.105 && finishAt === Infinity) {
        if (!setup.loop && index >= setup.steps) { finishAt = next + 0.32; break; }
        const step = index % setup.steps;
        play(step, Math.max(ctx.currentTime + 0.004, next + swingOffset(index, seconds, setup.swing, setup.microMs)));
        this.currentStep = index + 1;
        index++;
        next += seconds;
      }
    };
    tick();
    this.timer = window.setInterval(tick, 24);
  }

  private stopTransport() {
    window.clearInterval(this.timer);
    this.timer = undefined;
  }

  pauseRhythm() {
    if (this.timer !== undefined) this.pausedAt = this.currentStep;
    this.stopTransport();
    for (const voice of this.voices) this.stopVoice(voice, true);
  }

  stop() {
    this.playbackEpoch++;
    this.pauseRhythm();
    for (const cancel of this.cancellers) cancel();
    this.pausedAt = 0;
    this.currentStep = 0;
    for (const listener of this.stopListeners) listener();
  }

  close() {
    this.stop();
    const ctx = this.ctx;
    if (ctx) {
      ctx.removeEventListener("statechange", this.onState);
      this.master?.disconnect();
      this.bus?.disconnect();
      this.limit?.disconnect();
      this.analysis?.disconnect();
      if (ctx.state !== "closed") void ctx.close().catch(() => undefined);
    }
    this.ctx = undefined;
    this.noise = undefined;
    this.bus = undefined;
    this.limit = undefined;
    this.master = undefined;
    this.analysis = undefined;
    this.updateState();
  }
}
