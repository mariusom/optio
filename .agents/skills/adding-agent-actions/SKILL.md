---
name: adding-agent-actions
description: Exposes a UI action to assistants through the WebMCP optio_action tool, or changes agent tools. Use when changing src/agents, AgentAction, destructive confirmation, or the agent tool contract.
---

# Adding an agent action

Read [agent access](../../../docs/agent-access.md) first. Assistants act only through the real update loop, with the same rules as the UI.

1. Add the existing user message to `AgentAction` in `src/agents/actions.ts` (`Message.cases.X`). Expose only things a person can do; never store results, completion messages, or internal messages.
2. Every ID or value a UI control would constrain gets a check in `actionError`: unknown templates or sessions, invalid field values, actions out of phase.
3. A destructive action gets an entry in `confirmedActions`: its label, target, and the request messages that invalidate an approval. The UI's request/confirm sequence stays; the human confirms in the browser.
4. A new tool or a changed description goes in `src/agents/tools.ts`, and the tool contract in `docs/agent-access.md` changes with it.
5. Test it in `src/agents/agents.test.ts`, and in `src/agents/crud.browser.ts` against the real in-memory store. Success means the update loop dispatched the action, so a test reads state until the write shows.

Done when `pnpm check && pnpm typecheck && pnpm test` pass.
