import { spawnSync } from "node:child_process";
import { expect, test } from "vite-plus/test";

import { bypassReason } from "./commit-policy.mjs";

test.each([
  "git commit --no-verify -m 'wip'",
  "git push --no-verify",
  "git commit -n -m 'wip'",
  "git commit -anm 'wip'",
  "cd src && git commit -n",
  "VP_GIT_HOOKS=0 git commit -m 'wip'",
  "HUSKY=0 git commit -m 'wip'",
  "git -c core.hooksPath=/dev/null commit -m 'wip'",
  "git config --unset core.hooksPath",
  "pnpm exec vp hooks disable",
  "export VP_GIT_HOOKS=0",
  "git config --local vp.hooks.disabled true",
  "pnpm check\ngit commit --no-verify -m 'wip'",
  "env VP_GIT_HOOKS=0 git commit -m 'wip'",
  "git config core.hooksPath /tmp/none",
  "git -c 'core.hooksPath=/dev/null' commit -m 'wip'",
])("refuses %s", (command) => {
  expect(bypassReason(command)).toBeDefined();
});

test.each([
  "git commit -m 'Add keyed rows'",
  "git commit -am 'wip'",
  "git commit --amend --no-edit",
  "git log -n 5",
  "git status && pnpm test -- -n",
  "pnpm exec vp hooks status",
  "grep -rn no-verify-example docs",
  // Text that only mentions a bypass, such as documentation being written.
  "rg -- '--no-verify' docs",
  "python3 - <<'EOF'\ntext = 'agents cannot use --no-verify or vp hooks disable'\nEOF",
  "echo 'set `VP_GIT_HOOKS=0` to skip hooks' >> notes.md",
  // Commit messages that mention a flag.
  'git commit -m "Support pnpm -n flag"',
  "git commit -m 'Refuse --no-verify in agents'",
  "git config --get core.hooksPath",
])("allows %s", (command) => {
  expect(bypassReason(command)).toBeUndefined();
});

/** Runs the policy as Claude Code runs a PreToolUse hook. */
const runAsHook = (command) =>
  spawnSync(process.execPath, [new URL("commit-policy.mjs", import.meta.url).pathname], {
    input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
    encoding: "utf8",
  });

test("refuses through Claude Code's hook protocol with exit code 2", () => {
  const refused = runAsHook("git commit --no-verify -m 'wip'");
  expect(refused.status).toBe(2);
  expect(refused.stderr).toContain("--no-verify");
  expect(runAsHook("git commit -m 'wip'").status).toBe(0);
});
