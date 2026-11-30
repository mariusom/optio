import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";

import { buttonClass } from "@/components/ui/button";
import {
  getCurrentStyle,
  getCurrentStyleClasses,
  readStyle,
  saveStyle,
  setCurrentStyle,
} from "./style";

describe("component style preset", () => {
  it.effect("defaults invalid preferences and round-trips every style", () =>
    Effect.gen(function* () {
      const missing = yield* readStyle;
      expect(missing).toBe("nova");
      const store = yield* KeyValueStore.KeyValueStore;
      yield* store.set("optio-style", "unknown");
      const unknown = yield* readStyle;
      expect(unknown).toBe("nova");
      yield* store.set("optio-style", "default");
      const legacy = yield* readStyle;
      expect(legacy).toBe("nova");
      for (const style of [
        "nova",
        "vega",
        "maia",
        "lyra",
        "mira",
        "luma",
        "sera",
        "rhea",
      ] as const) {
        yield* saveStyle(style);
        const savedStyle = yield* readStyle;
        expect(savedStyle).toBe(style);
      }
    }).pipe(Effect.provide(KeyValueStore.layerMemory)),
  );

  it.effect("keeps a preset saved under the previous key and moves it", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      yield* store.set("optio-foldcn-style", "vega");
      const read = yield* readStyle;
      const moved = yield* store.get("optio-style");
      const previous = yield* store.get("optio-foldcn-style");
      expect(read).toBe("vega");
      expect(moved).toBe("vega");
      expect(previous).toBeUndefined();
    }).pipe(Effect.provide(KeyValueStore.layerMemory)),
  );

  it("uses resolved upstream classes while retaining Optio's touch target", async () => {
    await setCurrentStyle("nova");
    const nova = buttonClass();
    await setCurrentStyle("vega");
    const vega = buttonClass();
    await setCurrentStyle("nova");

    expect(vega).not.toBe(nova);
    expect(vega).toContain("h-11");
    expect(vega).toContain("rounded-md");
  });

  it("does not let a pending preset override a newer default selection", async () => {
    const earlier = setCurrentStyle("vega");
    const latest = setCurrentStyle("nova");
    expect(await earlier).toBe(false);
    expect(await latest).toBe(true);
    expect(getCurrentStyle()).toBe("nova");
    expect(getCurrentStyleClasses()).toEqual({});
  });
});
