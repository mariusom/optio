import { Array } from "effect";
import type { H, Ui } from "@/lib/view";

import { Check, ChevronRight, List, icon } from "@/components/app";
import { button } from "@/components/ui/button";
import { progress, progressLabel } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { Message } from "../../../messages";
import { formatClock } from "../../format";
import {
  bySortOrder,
  currentTask,
  isSectionDone,
  taskStartDate,
  type RunnerState,
  type RunnerTask,
} from "./runner";

// Live status pieces around the runner form: the header clock and task
// counter, required-answer progress, and confirmations.

// ── Header clock ────────────────────────────────────────────────────────────

/**
 * The live clock under the session name: a small task label and a large,
 * glanceable time. Not a live region: it would announce every second.
 */
export const sessionTimerView = (runner: RunnerState, h: H<Message>) => {
  const task = currentTask(runner);
  const isEditing = task !== null && task.isBeingEdited;
  const taskStart = task === null ? null : taskStartDate(task);
  const isRecording = !isEditing && taskStart !== null;
  // A task's time starts at its first answer, so an untouched task reads 00:00
  // rather than the session's time; with no task, the clock shows the session.
  const elapsed =
    task === null
      ? Math.max(0, runner.now - runner.startedAt)
      : taskStart === null
        ? 0
        : Math.max(0, runner.now - taskStart);
  const label =
    task === null
      ? "Session"
      : isEditing
        ? `Editing task ${task.orderIndex}`
        : `Task ${task.orderIndex}`;

  return h.div
    .class("flex min-w-0 items-center justify-center gap-2")
    .attr("data-slot", "timer")
    .children(
      h.span
        .class("flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted-foreground")
        .children(
          h.span
            .class(
              cn(
                "size-2 shrink-0 rounded-full",
                isEditing ? "bg-warning" : isRecording ? "bg-success animate-pulse" : "bg-border",
              ),
            )
            .attr("aria-hidden", "true"),
          label,
        ),
      isEditing
        ? []
        : [
            h.span
              .class("text-2xl leading-tight font-semibold tracking-tight text-foreground tabular")
              .children(formatClock(elapsed)),
          ],
    );
};

// ── Task counter ────────────────────────────────────────────────────────────

const tasksWord = (count: number) => (count === 1 ? "task" : "tasks");

/** Accessible name for the counter: starts with its visible "2 tasks". */
export const taskCountName = (runner: RunnerState, action: string) =>
  `${runner.completedCount} ${tasksWord(runner.completedCount)} recorded, ${action}`;

/**
 * "2 tasks" with a list icon. The number is re-keyed per count and briefly
 * scales in after a recording (static under reduced motion).
 */
export const taskCountLabel = (runner: RunnerState, h: H<Message>) => {
  const count = runner.completedCount;
  const justRecorded = runner.announcement?.kind === "recorded";
  return h.span.class("flex items-center gap-1.5 text-sm font-medium").children(
    icon(h, List, "size-5 shrink-0"),
    h.span.children(
      h.span
        .key(`task-count-${count}`)
        .class(
          cn(
            "inline-block tabular",
            justRecorded &&
              "text-success motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:duration-500",
          ),
        )
        .attr("data-slot", "task-count")
        .children(`${count}`),
      " ",
      h.span.class("max-[359px]:sr-only").children(tasksWord(count)),
    ),
  );
};

// ── Action bar status ───────────────────────────────────────────────────────

/** Required-answer progress stays visible at completion to keep the footer steady. */
export const requiredProgress = (task: RunnerTask, scope: string, h: H<Message>): Ui | null => {
  const required = Array.filter(task.sections, (section) => section.isRequired);
  if (required.length === 0) return null;
  const missing = Array.filter(required, (section) => !isSectionDone(section));
  const next = Array.sort(missing, bySortOrder)[0];
  const answered = required.length - missing.length;
  const text = `${answered} of ${required.length} required answered`;
  return h.div.class("flex min-h-11 items-center gap-2").children(
    progress(
      {
        id: `${scope}-required-answer-progress`,
        value: (answered / required.length) * 100,
        // The muted track barely shows on the light background; keep it visible.
        className:
          "min-w-0 flex-1 flex-nowrap items-center gap-2 [&>[data-slot=progress-track]]:h-1.5 [&>[data-slot=progress-track]]:flex-1 [&>[data-slot=progress-track]]:bg-foreground/15",
        ariaLabel: "Required answers",
        valueText: text,
        segments: required.length > 1 && required.length <= 8 ? required.length : undefined,
        children: [
          progressLabel(
            {
              className: "shrink-0 text-xs text-muted-foreground tabular",
              id: `${scope}-required-answer-label`,
            },
            [next === undefined ? text : `${answered}/${required.length} required`],
            h,
          ),
        ],
      },
      h,
    ),
    next === undefined
      ? []
      : [
          button(
            {
              variant: "ghost",
              className: "min-w-0 max-w-[55%] shrink gap-1 px-2 text-primary",
              onClick: Message.ClickedMissingAnswer({ sectionId: `${scope}-${next.id}` }),
            },
            [
              h.span.class("truncate").children("Next: ", h.bdi.children(next.name)),
              icon(h, ChevronRight, "size-4 shrink-0"),
            ],
            h,
          ),
        ],
  );
};

/**
 * The runner's polite status region. It is always rendered, so screen readers
 * already track it when a confirmation appears; empty, it takes no space.
 */
export const announcementView = (
  announcement: RunnerState["announcement"],
  isVisible: boolean,
  h: H<Message>,
) =>
  h.p
    .attr("role", "status")
    .attr("aria-live", "polite")
    .attr("data-slot", "runner-status")
    .class(
      cn(
        "flex items-center justify-center gap-1.5 text-sm font-medium empty:sr-only",
        announcement?.kind === "recorded" ? "text-success" : "text-foreground",
        !isVisible && "sr-only",
      ),
    )
    .children(announcement === null ? [] : [icon(h, Check, "size-4 shrink-0"), announcement.text]);
