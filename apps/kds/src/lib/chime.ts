export type KdsChimeKind = "new" | "critical";

export interface ChimeOscillator {
  type: string;
  frequency: {
    value: number;
    setValueAtTime?: (value: number, time: number) => void;
  };
  connect(destination: unknown): unknown;
  start(time: number): void;
  stop(time: number): void;
}

export interface ChimeGain {
  gain: {
    value: number;
    setValueAtTime?: (value: number, time: number) => void;
    exponentialRampToValueAtTime?: (value: number, time: number) => void;
  };
  connect(destination: unknown): unknown;
}

export interface ChimeAudioContext {
  currentTime: number;
  destination: unknown;
  state?: string;
  createOscillator(): ChimeOscillator;
  createGain(): ChimeGain;
  resume?(): Promise<void>;
  close?(): Promise<void>;
}

interface ChimeNote {
  frequency: number;
  offset: number;
  duration: number;
}

const CHIME_NOTES: Record<KdsChimeKind, ReadonlyArray<ChimeNote>> = {
  new: [
    { frequency: 880, offset: 0, duration: 0.16 },
    { frequency: 1174.66, offset: 0.11, duration: 0.22 },
  ],
  critical: [
    { frequency: 659.25, offset: 0, duration: 0.18 },
    { frequency: 440, offset: 0.15, duration: 0.26 },
  ],
};

function defaultCreateContext(): ChimeAudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  const candidate = window as unknown as {
    AudioContext?: new () => unknown;
    webkitAudioContext?: new () => unknown;
  };
  const Ctor = candidate.AudioContext ?? candidate.webkitAudioContext;
  if (!Ctor) {
    return null;
  }
  try {
    return new Ctor() as ChimeAudioContext;
  } catch {
    return null;
  }
}

export interface KdsChime {
  play(kind: KdsChimeKind): boolean;
}

/**
 * Short two-note Web Audio chime for new tickets and critical age crossings.
 * The device mute preference gates calls in the KDS hook before reaching here.
 * Failures (no audio device, blocked AudioContext) stay silent without
 * interrupting ticket flow.
 */
export function createKdsChime(
  options: { createContext?: () => ChimeAudioContext | null } = {},
): KdsChime {
  const createContext = options.createContext ?? defaultCreateContext;
  let context: ChimeAudioContext | null | undefined;

  const ensureContext = (): ChimeAudioContext | null => {
    if (context !== undefined) {
      return context;
    }
    context = createContext();
    return context;
  };

  return {
    play(kind: KdsChimeKind): boolean {
      const ctx = ensureContext();
      if (!ctx) {
        return false;
      }
      try {
        if (ctx.state === "suspended" && ctx.resume) {
          void ctx.resume().catch(() => {});
        }
        const base = ctx.currentTime;
        for (const note of CHIME_NOTES[kind]) {
          const oscillator = ctx.createOscillator();
          const gain = ctx.createGain();
          oscillator.type = "sine";
          oscillator.frequency.value = note.frequency;
          oscillator.frequency.setValueAtTime?.(note.frequency, base + note.offset);
          gain.gain.setValueAtTime?.(0.0001, base + note.offset);
          gain.gain.exponentialRampToValueAtTime?.(0.08, base + note.offset + 0.02);
          gain.gain.exponentialRampToValueAtTime?.(0.0001, base + note.offset + note.duration);
          oscillator.connect(gain);
          gain.connect(ctx.destination);
          oscillator.start(base + note.offset);
          oscillator.stop(base + note.offset + note.duration + 0.02);
        }
        return true;
      } catch {
        return false;
      }
    },
  };
}
