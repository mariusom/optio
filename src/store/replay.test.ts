import { Effect, Layer, Schema, Scope } from "effect";
import { EventJournal } from "effect/eventlog";
import { describe, expect, it } from "@effect/vitest";

import type { FieldDef } from "../domain/fields";
import { materialize } from "./materialize";
import { makeStore } from "./openStore";
import { events, type StoreEvent } from "./schema";
import { emptyState, type StoreState } from "./tables";

// The store's promises from docs/architecture.md, checked over random event
// sequences: replay rebuilds the same tables, a repeated event is harmless,
// and the handlers keep their invariants (one live session, first finish wins).

const at = (ms: number) => new Date(1_700_000_000_000 + ms);

const field = (id: string, defaultValue = ""): FieldDef => ({
  id,
  name: id,
  kind: "textInput",
  isRequired: false,
  defaultValue,
  sortOrder: 0,
  options: [],
  exclusiveOptions: [],
});

const record = (taskIdNumber: number) => ({
  taskIdNumber,
  taskType: "single",
  startedAt: at(10),
  endedAt: at(20),
  sections: [
    { sectionName: "A", value: "x", sectionType: "textInput", isRequired: false, startedAt: null },
  ],
});

const sessions = ["s1", "s2"] as const;
const tasks = ["k1", "k2", "k3"] as const;
const templates = ["t1", "t2"] as const;

/** Events a store can receive, over a few shared IDs so they interact. */
const pool: ReadonlyArray<StoreEvent> = [
  ...templates.flatMap((id) => [
    events.templateCreated({ id, name: id, isDefault: false, now: at(1) }),
    events.templateUpdated({
      id,
      name: `${id}!`,
      isDefault: true,
      fields: [field("q")],
      now: at(2),
    }),
    events.fieldsReplaced({ templateId: id, fields: [field("r")] }),
    events.templateDefaultSet({ id }),
    events.templateDeleted({ id }),
  ]),
  events.templatesSeeded({
    templates: [{ id: "seed", name: "Sample", isDefault: true, fields: [field("seed-q")] }],
    now: at(3),
  }),
  ...sessions.flatMap((id) => [
    events.sessionStarted({
      id,
      templateId: "t1",
      templateName: "t1",
      sessionName: "",
      now: at(4),
    }),
    events.sessionRenamed({ id, sessionName: `${id} renamed` }),
    events.sessionEnded({ id, endedAt: at(30), records: [record(1), record(2)] }),
    events.sessionLiveGraphCleared({ sessionId: id }),
    events.sessionDeleted({ id }),
    ...tasks.map((task, index) =>
      events.taskSpawned({ sessionId: id, id: task, orderIndex: index, fields: [field("f", "d")] }),
    ),
    ...tasks.map((task) => events.taskEditStarted({ sessionId: id, id: task })),
  ]),
  ...tasks.flatMap((id, index) => [
    events.taskFinished({ id, endedAt: at(40 + index) }),
    events.taskFinished({ id, endedAt: at(90 + index) }),
    events.taskEditFinished({ id }),
    events.taskEditCancelled({ id }),
    events.taskFieldValueChanged({ id: `${id}:f`, value: "typed", now: at(50) }),
    events.taskFieldValueChanged({ id: `${id}:f`, value: "", now: at(60) }),
  ]),
  events.backupRestored({
    now: at(70),
    templates: [{ id: "t2", name: "Restored", fields: [field("b")] }],
    sessions: [
      // Already present when s1 was started: restore must keep the existing one.
      {
        id: "s1",
        templateId: null,
        templateName: "Old",
        sessionName: "from backup",
        startedAt: at(5),
        endedAt: at(6),
        records: [record(3)],
      },
      {
        id: "s3",
        templateId: null,
        templateName: "Old",
        sessionName: "",
        startedAt: at(5),
        endedAt: at(6),
        records: [record(1), record(1)],
      },
    ],
  }),
];

const Steps = Schema.Array(
  Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: pool.length - 1 })),
);

const apply = (steps: ReadonlyArray<number>) => {
  const state = emptyState();
  for (const step of steps) materialize(state, pool[step]!);
  return state;
};

/** Each table's rows by key. Row order is not part of a table: queries sort what they show. */
const snapshot = (state: StoreState) =>
  Object.fromEntries(
    Object.entries(state).map(([table, rows]) => [
      table,
      [...(rows as Map<string, unknown>)].toSorted(([a], [b]) => a.localeCompare(b)),
    ]),
  );

/**
 * Applies `applied` in order and checks the handler rules after each event:
 * one live session and one default template, first finish and answer times
 * win, a restore only adds, tasks only in a live session, no orphaned answers.
 */
const expectHandlerRules = (applied: ReadonlyArray<StoreEvent>) => {
  const state = emptyState();
  const firstFinish = new Map<string, number>();
  for (const event of applied) {
    const before = snapshot(state);
    const startDates = new Map(
      [...state.sessionTaskFields].map(([id, row]) => [id, row.startDate?.getTime() ?? null]),
    );
    // Only spawning a task creates its answers afresh; nothing else resets them.
    const spawned = event.name === "v2.TaskSpawned" ? event.args : null;
    const intoLive = spawned !== null && state.sessions.get(spawned.sessionId)?.endedAt === null;
    materialize(state, event);
    // Tasks are only spawned into the live session.
    if (spawned !== null && !intoLive)
      expect(snapshot(state).sessionTasks).toEqual(before.sessionTasks);
    // Restoring a backup only adds: every existing row stays as it was.
    if (event.name === "v3.BackupRestored")
      for (const [table, rows] of Object.entries(before))
        expect(snapshot(state)[table]).toEqual(expect.arrayContaining(rows));
    // A field's first answer stamps its start; later writes, clears and
    // edit-cancel rollbacks keep it.
    for (const [id, row] of state.sessionTaskFields) {
      const previous = startDates.get(id);
      if (previous !== undefined && previous !== null && row.taskId !== spawned?.id)
        expect(row.startDate?.getTime()).toBe(previous);
    }
    const live = [...state.sessions.values()].filter((session) => session.endedAt === null);
    expect(live.length).toBeLessThanOrEqual(1);
    const defaults = [...state.templates.values()].filter((template) => template.isDefault === 1);
    expect(defaults.length).toBeLessThanOrEqual(1);
    if (spawned !== null) firstFinish.delete(spawned.id);
    for (const task of state.sessionTasks.values()) {
      if (task.endDate === null) {
        expect(firstFinish.has(task.id)).toBe(false);
        continue;
      }
      const first = firstFinish.get(task.id) ?? task.endDate.getTime();
      firstFinish.set(task.id, first);
      expect(task.endDate.getTime()).toBe(first);
    }
    for (const id of firstFinish.keys()) if (!state.sessionTasks.has(id)) firstFinish.delete(id);
    for (const section of state.taskSectionRecords.values())
      expect(state.taskRecords.has(section.taskRecordId)).toBe(true);
    for (const answer of state.sessionTaskFields.values())
      expect(state.sessionTasks.has(answer.taskId)).toBe(true);
  }
  return state;
};

describe("store replay properties", () => {
  it.prop(
    "a repeated event changes nothing",
    { steps: Steps, repeated: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 199 })) },
    ({ steps, repeated }) => {
      if (steps.length === 0) return;
      const index = repeated % steps.length;
      const doubled = [...steps.slice(0, index + 1), steps[index]!, ...steps.slice(index + 1)];
      expect(snapshot(apply(doubled))).toEqual(snapshot(apply(steps)));
    },
    { arbitrary: { runs: 300, size: 60 } },
  );

  it.prop(
    "keeps one live session and default, first times and existing rows, no orphaned answers",
    { steps: Steps },
    ({ steps }) => {
      expectHandlerRules(steps.map((step) => pool[step]!));
    },
    { arbitrary: { runs: 300, size: 60 } },
  );

  // Random sequences rarely reach this journey, so it runs every time.
  it("keeps a field's first answer time when an edit is cancelled", () => {
    const state = expectHandlerRules([
      events.sessionStarted({
        id: "s1",
        templateId: "t1",
        templateName: "t1",
        sessionName: "",
        now: at(4),
      }),
      events.taskSpawned({ sessionId: "s1", id: "k1", orderIndex: 0, fields: [field("f", "d")] }),
      events.taskFieldValueChanged({ id: "k1:f", value: "typed", now: at(50) }),
      events.taskFinished({ id: "k1", endedAt: at(55) }),
      events.taskEditStarted({ sessionId: "s1", id: "k1" }),
      events.taskFieldValueChanged({ id: "k1:f", value: "changed", now: at(60) }),
      events.taskEditCancelled({ id: "k1" }),
    ]);
    expect(state.sessionTaskFields.get("k1:f")).toMatchObject({
      value: "typed",
      startDate: at(50),
    });
  });

  it.effect.prop(
    "reopening the store replays the journal into the same tables",
    { steps: Steps },
    ({ steps }) =>
      Effect.gen(function* () {
        const journal = yield* EventJournal.makeMemory;
        const open = makeStore(Layer.succeed(EventJournal.EventJournal, journal), "in-memory").pipe(
          Scope.provide(Scope.makeUnsafe()),
        );
        const first = yield* open;
        // Commit in batches, as commands do, so the journal holds several entries.
        for (let start = 0; start < steps.length; start += 3)
          yield* first.commit(...steps.slice(start, start + 3).map((step) => pool[step]!));
        const written = first.query({ run: snapshot });
        const reopened = yield* open;
        const replayed = reopened.query({ run: snapshot });
        expect(replayed).toEqual(written);
        expect(written).toEqual(snapshot(apply(steps)));
      }),
    { arbitrary: { runs: 40, size: 30 } },
  );

  it.effect.prop(
    "a write the journal does not save leaves no trace, on screen or after reopening",
    {
      steps: Steps,
      refused: Schema.Array(Schema.Boolean),
    },
    ({ steps, refused }) =>
      Effect.gen(function* () {
        const memory = yield* EventJournal.makeMemory;
        let batch = 0;
        // The handlers run, then the journal refuses to commit: storage full,
        // or a tab killed before IndexedDB finished the write.
        const journal: typeof memory = {
          ...memory,
          writeMany: (options) =>
            refused[batch++]
              ? memory.writeMany({
                  ...options,
                  effect: (entries) =>
                    Effect.andThen(
                      options.effect(entries),
                      Effect.fail(
                        new EventJournal.EventJournalError({
                          method: "writeMany",
                          cause: "refused",
                        }),
                      ),
                    ),
                })
              : memory.writeMany(options),
        };
        const open = makeStore(Layer.succeed(EventJournal.EventJournal, journal), "in-memory").pipe(
          Scope.provide(Scope.makeUnsafe()),
        );
        const store = yield* open;
        const saved: Array<number> = [];
        for (let start = 0; start < steps.length; start += 3) {
          const chunk = steps.slice(start, start + 3);
          const refusedNow = refused[batch] ?? false;
          const exit = yield* Effect.exit(store.commit(...chunk.map((step) => pool[step]!)));
          expect(exit._tag).toBe(refusedNow ? "Failure" : "Success");
          if (!refusedNow) saved.push(...chunk);
          // Later writes decide from the saved tables, never from the refused one.
          const shown = store.query({ run: snapshot });
          expect(shown).toEqual(snapshot(apply(saved)));
        }
        const reopened = yield* open;
        const replayed = reopened.query({ run: snapshot });
        expect(replayed).toEqual(snapshot(apply(saved)));
      }),
    { arbitrary: { runs: 40, size: 30 } },
  );
});
