import type { SoundKind } from "./storage";

// Tiny synthesized key sounds: no audio files, no latency from decoding.
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function ensure() {
  if (!ctx) {
    ctx = new AudioContext();
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  }
  return ctx;
}

export function playKey(kind: SoundKind, error = false) {
  if (kind === "off") return;
  const ac = ensure();
  const t = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;

  const filter = ac.createBiquadFilter();
  const gain = ac.createGain();
  if (kind === "click") {
    filter.type = "highpass";
    filter.frequency.value = error ? 900 : 2200;
    gain.gain.setValueAtTime(0.25, t);
  } else {
    filter.type = "lowpass";
    filter.frequency.value = error ? 300 : 650;
    gain.gain.setValueAtTime(0.9, t);
  }
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(t);
  src.stop(t + 0.07);
}
