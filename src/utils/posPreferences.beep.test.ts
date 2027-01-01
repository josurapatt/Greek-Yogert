import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FakeAudioContextInstance = {
  state: AudioContextState;
  resume: ReturnType<typeof vi.fn>;
  createOscillator: ReturnType<typeof vi.fn>;
  createGain: ReturnType<typeof vi.fn>;
};

describe("playNotificationBeep AudioContext reuse", () => {
  let instances: FakeAudioContextInstance[];
  let originalAudioContext: PropertyDescriptor | undefined;

  beforeEach(() => {
    vi.resetModules();
    instances = [];
    originalAudioContext = Object.getOwnPropertyDescriptor(
      window,
      "AudioContext",
    );
    class FakeAudioContext {
      state: AudioContextState = "running";
      destination = {};
      resume = vi.fn(async () => {
        this.state = "running";
      });
      createOscillator = vi.fn(() => ({
        frequency: { value: 0 },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      }));
      createGain = vi.fn(() => ({
        gain: { value: 0 },
        connect: vi.fn(),
      }));

      constructor() {
        instances.push(this);
      }
    }
    Object.defineProperty(window, "AudioContext", {
      value: FakeAudioContext,
      configurable: true,
    });
  });

  afterEach(() => {
    if (originalAudioContext) {
      Object.defineProperty(window, "AudioContext", originalAudioContext);
    } else {
      Reflect.deleteProperty(window, "AudioContext");
    }
  });

  it("reuses one AudioContext, resumes it when suspended, and recreates it when closed", async () => {
    const { playNotificationBeep } = await import("./posPreferences");

    expect(playNotificationBeep()).toBe(true);
    expect(playNotificationBeep()).toBe(true);
    expect(instances).toHaveLength(1);
    expect(instances[0].createOscillator).toHaveBeenCalledTimes(2);

    instances[0].state = "suspended";
    expect(playNotificationBeep()).toBe(true);
    expect(instances[0].resume).toHaveBeenCalledTimes(1);

    instances[0].state = "closed";
    expect(playNotificationBeep()).toBe(true);
    expect(instances).toHaveLength(2);
    expect(instances[0].resume).toHaveBeenCalledTimes(1);
    expect(instances[1].createOscillator).toHaveBeenCalledTimes(1);
  });

  it("resumes an interrupted AudioContext without recreating it", async () => {
    const { playNotificationBeep } = await import("./posPreferences");

    expect(playNotificationBeep()).toBe(true);
    expect(instances).toHaveLength(1);

    instances[0].state = "interrupted" as AudioContextState;
    expect(playNotificationBeep()).toBe(true);
    expect(instances).toHaveLength(1);
    expect(instances[0].resume).toHaveBeenCalledTimes(1);
  });
});
