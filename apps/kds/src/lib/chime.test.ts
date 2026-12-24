import { describe, expect, it } from "vitest";
import { type ChimeAudioContext, createKdsChime } from "./chime";

function fakeContext(): { context: ChimeAudioContext; frequencies: number[] } {
  const frequencies: number[] = [];
  const context: ChimeAudioContext = {
    currentTime: 1,
    destination: {},
    state: "running",
    createOscillator: () => {
      const frequency = {
        value: 0,
        setValueAtTime: (value: number) => {
          frequency.value = value;
        },
      };
      frequencies.push(0);
      return {
        type: "sine",
        frequency,
        connect: () => undefined,
        start: () => {
          frequencies[frequencies.length - 1] = frequency.value;
        },
        stop: () => undefined,
      };
    },
    createGain: () => ({
      gain: {
        value: 1,
        setValueAtTime: () => undefined,
        exponentialRampToValueAtTime: () => undefined,
      },
      connect: () => undefined,
    }),
  };
  return { context, frequencies };
}

describe("KDS chime", () => {
  it("schedules two-note chimes for new and critical tickets", () => {
    const { context, frequencies } = fakeContext();
    let created = 0;
    const chime = createKdsChime({
      createContext: () => {
        created += 1;
        return context;
      },
    });
    expect(chime.play("new")).toBe(true);
    expect(chime.play("critical")).toBe(true);
    expect(created).toBe(1);
    expect(frequencies).toEqual([880, 1174.66, 659.25, 440]);
  });

  it("stays silent when audio is unavailable and survives scheduling errors", () => {
    expect(createKdsChime({ createContext: () => null }).play("new")).toBe(false);
    const broken = createKdsChime({
      createContext: () => ({
        currentTime: 0,
        destination: {},
        createOscillator: () => {
          throw new Error("no audio");
        },
        createGain: () => {
          throw new Error("no gain");
        },
      }),
    });
    expect(broken.play("new")).toBe(false);
  });
});
