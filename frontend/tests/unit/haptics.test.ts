import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tap } from "@/lib/haptics";
import { DEFAULT_SETTINGS, useStore } from "@/lib/store";

describe("haptics", () => {
  const vibrate = vi.fn(() => true);

  beforeEach(() => {
    vibrate.mockClear();
    Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
    useStore.setState({ settings: { ...DEFAULT_SETTINGS } });
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, "vibrate");
  });

  it("taps by default", () => {
    tap();
    expect(vibrate).toHaveBeenCalledWith(12);
  });

  it("stays still in calm mode and with reduced motion", () => {
    useStore.setState({ settings: { ...DEFAULT_SETTINGS, calm: true } });
    tap();
    useStore.setState({ settings: { ...DEFAULT_SETTINGS, motion: "reduce" } });
    tap();
    useStore.setState({ settings: { ...DEFAULT_SETTINGS } });
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    tap();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("does nothing where vibration is not supported", () => {
    Reflect.deleteProperty(navigator, "vibrate");
    expect(() => tap()).not.toThrow();
  });
});
