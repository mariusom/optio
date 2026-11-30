// Refuses shell commands that skip the pre-commit checks; see scripts/commit-policy.mjs.
import { bypassReason } from "../../scripts/commit-policy.mjs";

/** @param {import("@ampcode/plugin").PluginAPI} amp */
export default function commitGuard(amp) {
  amp.on("tool.call", (event) => {
    const reason = bypassReason(amp.helpers.shellCommandFromToolCall(event)?.command ?? "");
    return reason === undefined
      ? { action: "allow" }
      : { action: "reject-and-continue", message: reason };
  });
}
