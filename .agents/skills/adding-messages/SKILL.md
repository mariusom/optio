---
name: adding-messages
description: Adds an app message and its update handler, or a command that a handler returns. Use when a UI control, subscription, or command result needs a new Message in src/messages.ts.
---

# Adding a message

Read [architecture](../../../docs/architecture.md) "Where behavior lives" first.

1. Define the message in `src/messages.ts`, in the section for its feature. Name it for what happened: `Clicked…`, `Changed…`, `Confirmed…`, `Got…` (a store read), `Succeeded…`/`Failed…` (a command result), or `Completed…` (a command whose one answer covers both outcomes).
2. Add the handler to the feature's `src/app/*Update.ts` group: add the tag to its `Pick<AllHandlers, …>` list, then the handler. `src/app/update.ts` fails to compile until some group handles every tag.
3. Handlers stay pure. A store write or other effect is a `Command.make` in the feature's `web/features/*/…Commands.ts`, returned in `commands`; it writes through `withStore(...).pipe(serialized, …)` and answers with a result message. In `update`, IDs come from `takeId`, never a clock or random source; a command captures times with `DateTime.nowAsDate` and puts them in the event.
4. A message carrying a store read for one item names the item's ID in its payload, and its handler ignores results whose ID no longer matches the route, including a late "not found" (see `GotHistoryDetail`).
5. Test through the screen: apply messages with `update` and assert what renders with `appScene` (`src/app/appScene.ts`) or `viewScene` (`src/web/features/viewScene.ts`), as `src/app/staleResults.test.ts` does.
6. If an assistant should send it, follow the `adding-agent-actions` skill too.

Done when `pnpm check && pnpm typecheck && pnpm test:unit` pass.
