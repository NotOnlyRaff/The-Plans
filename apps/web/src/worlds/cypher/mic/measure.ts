/**
 * Misure verificabili di una registrazione, calcolate sul segnale decodificato: picco, RMS e regioni di silenzio
 * sotto una soglia dichiarata. Nessuna valutazione di qualità, intonazione o "bravura".
 */
export interface Measures { durationMs: number; peak: number; rmsDb: number; silence: { fromMs: number; toMs: number }[]; silenceThresholdDb: number }

export function measure(samples: Float32Array, sampleRate: number, thresholdDb = -45, minSilenceMs = 400): Measures {
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = Math.abs(samples[i]!);
    if (v > peak) peak = v;
    sum += v * v;
  }
  const rms = samples.length ? Math.sqrt(sum / samples.length) : 0;
  const rmsDb = rms > 0 ? Math.max(-200, 20 * Math.log10(rms)) : -200;
  const window = Math.max(1, Math.round(sampleRate * 0.05));
  const threshold = 10 ** (thresholdDb / 20);
  const silence: { fromMs: number; toMs: number }[] = [];
  let start = -1;
  for (let i = 0; i < samples.length; i += window) {
    let s = 0;
    const end = Math.min(samples.length, i + window);
    for (let j = i; j < end; j += 1) s += samples[j]! * samples[j]!;
    const quiet = Math.sqrt(s / (end - i)) < threshold;
    if (quiet && start < 0) start = i;
    if ((!quiet || end === samples.length) && start >= 0) {
      const to = quiet ? end : i;
      const fromMs = Math.round((start / sampleRate) * 1000);
      const toMs = Math.round((to / sampleRate) * 1000);
      if (toMs - fromMs >= minSilenceMs) silence.push({ fromMs, toMs });
      start = -1;
    }
  }
  return { durationMs: Math.round((samples.length / sampleRate) * 1000), peak: Math.min(1, peak), rmsDb: Math.round(rmsDb * 10) / 10, silence: silence.slice(0, 2000), silenceThresholdDb: thresholdDb };
}

/** Formato di registrazione supportato dal browser, verificato a runtime (nessuna ipotesi sul browser). */
export function recorderType() {
  const candidates = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];
  return candidates.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) ?? "";
}

/** Inviluppo per la forma d'onda (massimi assoluti per blocco). */
export function envelope(samples: Float32Array, points = 600) {
  const out = new Float32Array(points);
  const block = Math.max(1, Math.floor(samples.length / points));
  for (let p = 0; p < points; p += 1) {
    let max = 0;
    for (let i = p * block; i < Math.min(samples.length, (p + 1) * block); i += 1) max = Math.max(max, Math.abs(samples[i]!));
    out[p] = max;
  }
  return out;
}
