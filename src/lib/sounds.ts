import { publicAsset, storageKey } from "./sitePaths";

// Plays our synthesized sounds (public/sounds, CC0) through Web Audio for low latency.

export type SoundName = "move" | "capture" | "castle" | "check" | "promote" | "start" | "end" | "lowtime" | "correct" | "wrong";

const NAMES: SoundName[] = ["move", "capture", "castle", "check", "promote", "start", "end", "lowtime", "correct", "wrong"];
const MUTE_KEY = storageKey("sound-muted");

let ctx: AudioContext | null = null;
let loading: Promise<void> | null = null;
const buffers = new Map<SoundName, AudioBuffer>();
let mutedMemory=false;
const muteListeners = new Set<(muted: boolean) => void>();

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

export function preloadSounds(): Promise<void> {
  const ac = audioContext();
  if (!ac) return Promise.resolve();
  loading ??= Promise.all(
    NAMES.map(async (name) => {
      try {
        const res = await fetch(publicAsset(`/sounds/${name}.wav`));
        buffers.set(name, await ac.decodeAudioData(await res.arrayBuffer()));
      } catch {
        // A missing sound should never break a game.
      }
    }),
  ).then(() => undefined);
  return loading;
}

export function isMuted(): boolean {
  try {
    const stored=localStorage.getItem(MUTE_KEY);
    return stored===null?mutedMemory:stored==="1";
  } catch {
    return mutedMemory;
  }
}

export function setMuted(muted: boolean) {
  mutedMemory=muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // Storage can be unavailable (private mode); the toggle still works for this page.
  }
  muteListeners.forEach((l) => l(muted));
}

export function onMuteChange(listener: (muted: boolean) => void): () => void {
  muteListeners.add(listener);
  return () => muteListeners.delete(listener);
}

export function playSound(name: SoundName, volume = 0.9) {
  if (isMuted()) return;
  const ac = audioContext();
  if (!ac) return;
  if (ac.state === "suspended") void ac.resume().catch(() => undefined);
  const buffer = buffers.get(name);
  if (!buffer) {
    void preloadSounds();
    return;
  }
  const source = ac.createBufferSource();
  const gain = ac.createGain();
  gain.gain.value = volume;
  source.buffer = buffer;
  source.connect(gain).connect(ac.destination);
  source.start();
}
