import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VolumeController } from "../volumeController";

describe("VolumeController", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("sends ZERO RPCs during an Alexa drag and exactly ONE on release", async () => {
    const setRemoteVolume = vi.fn().mockResolvedValue(undefined);
    const vc = new VolumeController({ setRemoteVolume });
    const alexa = { player_id: "echo-1", provider: "alexa", volume_level: null };

    vc.beginDrag(alexa, 20);
    for (let v = 21; v <= 70; v++) {
      vc.updateDrag(alexa, v);
      vi.advanceTimersByTime(16);
    }

    expect(setRemoteVolume).not.toHaveBeenCalled();
    expect(vc.getView(alexa).displayVolume).toBe(70);
    expect(vc.getView(alexa).commitOnRelease).toBe(true);

    vc.endDrag(alexa, 70);
    await vi.runAllTimersAsync();

    expect(setRemoteVolume).toHaveBeenCalledTimes(1);
    expect(setRemoteVolume).toHaveBeenCalledWith("echo-1", 70);
    // Persists remembered volume even though Alexa still reports volume_level: null
    expect(vc.getView(alexa).displayVolume).toBe(70);
    expect(vc.getView(alexa).isEstimated).toBe(true);
  });

  it("coalesces rapid commits with single-flight locking (no request spam)", async () => {
    let resolveFirst!: () => void;
    const setRemoteVolume = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((res) => {
            resolveFirst = res;
          })
      )
      .mockResolvedValue(undefined);

    const vc = new VolumeController({ setRemoteVolume });
    const alexa = { player_id: "echo-2", provider: "alexa", volume_level: 30 };

    vc.endDrag(alexa, 40);
    expect(setRemoteVolume).toHaveBeenCalledTimes(1);
    expect(setRemoteVolume).toHaveBeenLastCalledWith("echo-2", 40);

    // Fire 5 more commits while the first slow Alexa call is still in flight
    vc.endDrag(alexa, 45);
    vc.endDrag(alexa, 50);
    vc.endDrag(alexa, 55);
    vc.endDrag(alexa, 60);
    vc.endDrag(alexa, 65);

    // Still only 1 in flight!
    expect(setRemoteVolume).toHaveBeenCalledTimes(1);

    // Resolve first call -> only ONE follow-up with the latest target (65)
    resolveFirst();
    await Promise.resolve();
    await Promise.resolve();

    expect(setRemoteVolume).toHaveBeenCalledTimes(2);
    expect(setRemoteVolume).toHaveBeenLastCalledWith("echo-2", 65);
  });

  it("ignores stale server volume updates during the settle lock window", async () => {
    let now = 10_000;
    const setRemoteVolume = vi.fn().mockResolvedValue(undefined);
    const vc = new VolumeController({ setRemoteVolume }, () => now);
    const alexa = { player_id: "echo-3", provider: "alexa", volume_level: 25 };

    vc.endDrag(alexa, 75);
    await Promise.resolve();

    // 1 second later, stale server still reports 25 -> slider MUST NOT snap back
    now += 1000;
    expect(vc.getView({ ...alexa, volume_level: 25 }).displayVolume).toBe(75);

    // After settle window expires (>3.5s), fresh server state is respected again
    now += 4000;
    expect(vc.getView({ ...alexa, volume_level: 72 }).displayVolume).toBe(72);
  });

  it("coalesces rapid nudge (+ / - / wheel) bursts into a single RPC", async () => {
    const setRemoteVolume = vi.fn().mockResolvedValue(undefined);
    const vc = new VolumeController({ setRemoteVolume });
    const alexa = { player_id: "echo-4", provider: "alexa", volume_level: 30 };

    vc.nudge(alexa, 5);
    vi.advanceTimersByTime(100);
    vc.nudge(alexa, 5);
    vi.advanceTimersByTime(100);
    vc.nudge(alexa, 5);
    vi.advanceTimersByTime(100);
    vc.nudge(alexa, 5);

    expect(setRemoteVolume).not.toHaveBeenCalled();
    expect(vc.getView(alexa).displayVolume).toBe(50);

    await vi.advanceTimersByTimeAsync(350);
    expect(setRemoteVolume).toHaveBeenCalledTimes(1);
    expect(setRemoteVolume).toHaveBeenCalledWith("echo-4", 50);
  });

  it("applies 0ms local gain for Sendspin players while throttling server RPCs", () => {
    const setRemoteVolume = vi.fn().mockResolvedValue(undefined);
    const setLocalSendspinVolume = vi.fn();
    const vc = new VolumeController({ setRemoteVolume, setLocalSendspinVolume });
    const local = { player_id: "web-1", provider: "sendspin", volume_level: 50 };

    vc.beginDrag(local, 55);
    vc.updateDrag(local, 60);
    vc.updateDrag(local, 65);

    expect(setLocalSendspinVolume).toHaveBeenCalledWith("web-1", 55);
    expect(setLocalSendspinVolume).toHaveBeenCalledWith("web-1", 60);
    expect(setLocalSendspinVolume).toHaveBeenCalledWith("web-1", 65);
  });
});
