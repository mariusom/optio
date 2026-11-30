import { Effect, Schema } from "effect";
import * as KeyValueStore from "effect/persistence/KeyValueStore";

export const StylePreset = Schema.Literals([
  "nova",
  "vega",
  "maia",
  "lyra",
  "mira",
  "luma",
  "sera",
  "rhea",
]);
export type StylePreset = typeof StylePreset.Type;
export const stylePresets = StylePreset.literals;
const storageKey = "optio-style";
/** Where builds before 2026-11-30 saved the preset; moved to `storageKey` on read. */
const previousStorageKey = "optio-foldcn-style";

let currentStyle: StylePreset = "nova";
let selection = 0;
let currentClasses: Readonly<Record<string, string>> = {};

export const getCurrentStyle = (): StylePreset => currentStyle;
export const getCurrentStyleClasses = () => currentClasses;
// @effect-diagnostics-next-line asyncFunction:off -- Promise API awaited by tests; Effect callers wrap it in tryPromise
export const setCurrentStyle = async (style: StylePreset): Promise<boolean> => {
  const request = ++selection;
  // Nova uses the local component classes. Other presets are only needed when
  // selected in Settings or restored from a saved preference.
  const classes =
    style === "nova" ? {} : (await import("./stylePresets")).stylePresetClasses[style]!;
  if (request !== selection) return false;
  currentClasses = classes;
  currentStyle = style;
  return true;
};

export const readStyle = Effect.gen(function* () {
  const store = yield* KeyValueStore.KeyValueStore;
  const saved = yield* store.get(storageKey);
  const previous = saved === undefined ? yield* store.get(previousStorageKey) : undefined;
  if (previous !== undefined) {
    yield* store
      .set(storageKey, previous)
      .pipe(Effect.andThen(store.remove(previousStorageKey)), Effect.ignore);
  }
  const value = saved ?? previous;
  return yield* Schema.decodeUnknownEffect(StylePreset)(value).pipe(
    Effect.orElseSucceed(() => "nova" as const),
  );
});

export const saveStyle = Effect.fn("saveStyle")(function* (style: StylePreset) {
  const store = yield* KeyValueStore.KeyValueStore;
  yield* store.set(storageKey, style);
});
