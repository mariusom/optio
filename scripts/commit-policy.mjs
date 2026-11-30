// Refuses shell commands that would skip the pre-commit hook (.vite-hooks).
// Agent harnesses call it before running a command: Amp through
// .amp/plugins/commit-guard.js and Claude Code through .claude/settings.json.
// It stops an agent, not a person: from a terminal, git honours every bypass,
// and CI runs the same checks on every pull request.

import { pathToFileURL } from "node:url";

const HOOK_SWITCH = /^(?:VP_GIT_HOOKS|VITE_GIT_HOOKS|HUSKY)=0$/;

/** Each way a git or vp command skips the hook, with what to say instead. */
const BYPASSES = [
  ["git", /(?:^|\s)--no-verify(?=\s|=|$)/, "`--no-verify` skips the pre-commit checks."],
  [
    "git",
    /\bcommit\b.*\s-[a-zA-Z]*n[a-zA-Z]*(?=\s|$)/,
    "`git commit -n` skips the pre-commit checks.",
  ],
  [
    "git",
    /(?:-c\s*|--unset(?:-all)?\s+)core\.hooksPath\b|\bcore\.hooksPath\s+\S/,
    "Changing `core.hooksPath` detaches the project's hooks.",
  ],
  ["git", /\bvp\.hooks\.disabled\b/, "Disabling Vite+ hooks skips the pre-commit checks."],
  ["vp", /\bhooks\s+disable\b/, "Disabling Vite+ hooks skips the pre-commit checks."],
];

/**
 * One simple command: its leading `NAME=value` assignments, the program it
 * runs (`git`, `vp` through pnpm or npx, or anything else) and its arguments.
 */
const parseSegment = (segment) => {
  const all = segment.trim().split(/\s+/);
  // `env NAME=value git …` sets the same variables as a leading assignment.
  const words = all[0] === "env" ? all.slice(1) : all;
  if (words[0] === "export") return { env: words.slice(1), program: "export", args: "" };
  const firstCommand = words.findIndex((word) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(word));
  const env = firstCommand === -1 ? words : words.slice(0, firstCommand);
  const rest = firstCommand === -1 ? [] : words.slice(firstCommand);
  const launcher = rest[0] === "pnpm" || rest[0] === "npx" ? (rest[1] === "exec" ? 2 : 1) : 0;
  return { env, program: rest[launcher] ?? "", args: rest.slice(launcher + 1).join(" ") };
};

const segmentReason = (segment) => {
  const { env, program, args } = parseSegment(segment);
  if (env.some((word) => HOOK_SWITCH.test(word)))
    return "Setting the hook variable to 0 turns the hooks off.";
  return BYPASSES.find(([tool, pattern]) => tool === program && pattern.test(args))?.[2];
};

/** Why `command` would skip the pre-commit checks, or undefined when it is fine. */
export const bypassReason = (command) => {
  // Quoted text, such as a commit message, is an argument, not a flag. A
  // whole-word quoted value keeps its word so `git -c 'core.hooksPath=x'` still counts.
  const unquoted = command.replace(/'[^']*'|"[^"]*"/g, (quoted) =>
    /^.[^\s]*.$/.test(quoted) ? quoted.slice(1, -1) : "''",
  );
  for (const segment of unquoted.split(/\n|;|&&|\|\||\|/)) {
    const reason = segmentReason(segment);
    if (reason !== undefined)
      return `${reason} Fix what the checks report instead; if a check is wrong, change the check and say why.`;
  }
  return undefined;
};

/** Claude Code PreToolUse hook: the tool call arrives as JSON on stdin; exit 2 refuses it. */
const runAsClaudeHook = async () => {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  const reason = bypassReason(JSON.parse(input).tool_input?.command ?? "");
  if (reason === undefined) return;
  process.stderr.write(reason);
  process.exitCode = 2;
};

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href)
  await runAsClaudeHook();
