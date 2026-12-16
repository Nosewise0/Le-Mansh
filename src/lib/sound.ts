import { useSyncExternalStore } from "react";

// Off by default. Connect every sound to soundOutput().

let context: AudioContext | null = null;
let output: GainNode | null = null;
let on = false;
const listeners = new Set<() => void>();

export function soundOutput(): GainNode | null {
  return output;
}

export function toggleSound() {
  on = !on;
  if (on && !context) start();
  if (context && output) {
    if (on) void context.resume();
    output.gain.setTargetAtTime(on ? 1 : 0, context.currentTime, 0.25);
  }
  for (const listener of listeners) listener();
}

export function useSound(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => on,
    () => false,
  );
}

function start() {
  context = new AudioContext();
  output = context.createGain();
  output.gain.value = 0;
  output.connect(context.destination);
  roomTone(context, output);

  // mute in background tabs
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void context?.suspend();
    else if (on) void context?.resume();
  });
}

function roomTone(context: AudioContext, output: AudioNode) {
  const seconds = 6;
  const { sampleRate } = context;
  const buffer = context.createBuffer(1, seconds * sampleRate, sampleRate);
  const samples = buffer.getChannelData(0);
  let level = 0;
  for (let i = 0; i < samples.length; i++) {
    level = (level + (Math.random() * 2 - 1) * 0.02) * 0.998;
    samples[i] = level;
  }
  // crossfade the ends, so the loop has no click
  const blend = sampleRate / 2;
  for (let i = 0; i < blend; i++) {
    const t = i / blend;
    const tail = samples.length - blend + i;
    samples[tail] = samples[tail] * (1 - t) + samples[i] * t;
  }
  const air = context.createBufferSource();
  air.buffer = buffer;
  air.loop = true;
  air.loopStart = 0.5;
  const airLevel = context.createGain();
  airLevel.gain.value = 0.35;
  air.connect(airLevel).connect(output);
  air.start();

  for (const [pitch, loudness] of [
    [55, 0.02],
    [110.4, 0.008],
  ]) {
    const hum = context.createOscillator();
    hum.frequency.value = pitch;
    const humLevel = context.createGain();
    humLevel.gain.value = loudness;
    hum.connect(humLevel).connect(output);
    hum.start();
  }
}
