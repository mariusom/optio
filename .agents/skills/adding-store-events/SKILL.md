---
name: adding-store-events
description: Adds or changes a stored event and its handler in src/store. Use when a feature needs to persist something new, or a table, event payload, or materialize handler changes.
---

# Adding a store event

Read [architecture](../../../docs/architecture.md) "Storage and timing constraints" first. The journal is the stored data; tables are rebuilt from it on every open.

1. Add the definition to `definitions` in `src/store/schema.ts`, with the key function for its primary key (`byId`, `bySession` or `single`), and `.add(d.yourEvent)` to `StoreEvents`. The name is `v<N>.PastTenseVerb`. A stored name or payload never changes: to change one, add a new version and keep the old handler so old journals still replay.
2. Put clock times and IDs in the payload (`now: Schema.DateFromMillis`); the command captures them.
3. Add the handler to `src/store/materialize.ts`. It reads only the state and the payload, and guards its own invariants, so a repeated or replayed event is harmless: one live session, first finish time and first-answer `startDate` win, restores only add.
4. Add a read in `src/store/queries.ts` if a screen needs it. Queries sort what they return; table row order carries no meaning.
5. Add the event to the `pool` in `src/store/replay.test.ts`, over the IDs already there so it interacts with other events, and add any new invariant to `expectHandlerRules`. A journey that random sequences rarely reach gets its own example, as edit-cancel does. Then plant the bug the guard prevents and check that a property fails.

Done when `pnpm exec vp test run --project unit src/store` passes and the planted bug fails it.
