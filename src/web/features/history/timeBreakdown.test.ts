import { Schema } from "effect";
import { describe, expect, it } from "@effect/vitest";

import { formatShare, timeBreakdown, wholePercents } from "./timeBreakdown";

const section = (sectionName: string, sectionType: string, value: string) => ({
  sectionName,
  sectionType,
  value,
});

const task = (
  durationMs: number,
  sections: ReadonlyArray<ReturnType<typeof section>>,
  startedAt: number | null = 0,
) => ({ startedAt, endedAt: startedAt === null ? null : startedAt + durationMs, sections });

const summary = (tasks: Parameters<typeof timeBreakdown>[0]) =>
  timeBreakdown(tasks).map((question) => ({
    question: question.question,
    totalMs: question.totalMs,
    segments: question.segments.map(({ label, kind, durationMs, share, slot }) => ({
      label,
      kind,
      durationMs,
      share,
      slot,
    })),
  }));

describe("timeBreakdown", () => {
  it("totals task time per answer, most time first, with unanswered last", () => {
    expect(
      summary([
        task(1_000, [section("Activity", "radio", "Walk")]),
        task(6_000, [section("Activity", "radio", "Wait")]),
        task(2_000, [section("Activity", "radio", "Walk")]),
        task(2_000, [section("Activity", "radio", "")]),
      ]),
    ).toEqual([
      {
        question: "Activity",
        totalMs: 11_000,
        segments: [
          { label: "Wait", kind: "answer", durationMs: 6_000, share: 6 / 11, slot: 0 },
          { label: "Walk", kind: "answer", durationMs: 3_000, share: 3 / 11, slot: 1 },
          { label: "Unanswered", kind: "unanswered", durationMs: 2_000, share: 2 / 11, slot: null },
        ],
      },
    ]);
  });

  it("names yes/no answers and keeps Yes first", () => {
    const [question] = summary([
      task(5_000, [section("Value added", "boolean", "false")]),
      task(1_000, [section("Value added", "boolean", "true")]),
    ]);
    expect(question?.segments.map((segment) => [segment.label, segment.durationMs])).toEqual([
      ["Yes", 1_000],
      ["No", 5_000],
    ]);
  });

  it("only covers single-choice and yes/no questions answered at least once", () => {
    expect(
      summary([
        task(1_000, [
          section("Notes", "textInput", "hello"),
          section("Tags", "checkbox", "A,B"),
          section("Never answered", "radio", ""),
          section("Count", "counter", "3"),
        ]),
      ]),
    ).toEqual([]);
  });

  it("leaves out tasks without both a start and an end", () => {
    expect(
      summary([
        task(1_000, [section("Activity", "radio", "Walk")], null),
        { startedAt: 0, endedAt: null, sections: [section("Activity", "radio", "Walk")] },
      ]),
    ).toEqual([]);
  });

  it("skips questions whose tasks took no time", () => {
    expect(summary([task(0, [section("Activity", "radio", "Walk")])])).toEqual([]);
  });

  it("keeps the top five answers and folds the rest into Other", () => {
    const answers = ["A", "B", "C", "D", "E", "F", "G"];
    const [question] = summary(
      answers.map((answer, index) =>
        task((answers.length - index) * 1_000, [section("Step", "radio", answer)]),
      ),
    );
    expect(question?.segments.map((segment) => [segment.label, segment.slot])).toEqual([
      ["A", 0],
      ["B", 1],
      ["C", 2],
      ["D", 3],
      ["E", 4],
      ["Other", 5],
    ]);
    expect(question?.segments.at(-1)?.durationMs).toBe(3_000);
  });

  it("shows a sixth answer by name instead of an Other holding one answer", () => {
    const answers = ["A", "B", "C", "D", "E", "F"];
    const [question] = summary(
      answers.map((answer) => task(1_000, [section("Step", "radio", answer)])),
    );
    expect(question?.segments.map((segment) => segment.label)).toEqual(answers);
  });

  it("keeps questions sharing a name apart, in question order", () => {
    const breakdown = timeBreakdown([
      task(1_000, [section("Place", "radio", "In"), section("Place", "radio", "Out")]),
    ]);
    expect(breakdown.map((question) => [question.key, question.segments[0]?.label])).toEqual([
      ["Place#0", "In"],
      ["Place#1", "Out"],
    ]);
  });
});

describe("formatShare", () => {
  it("shows whole percentages without hiding slivers", () => {
    expect(formatShare({ share: 0.456, percent: 46 })).toBe("46%");
    expect(formatShare({ share: 1, percent: 100 })).toBe("100%");
    expect(formatShare({ share: 0.001, percent: 0 })).toBe("<1%");
    expect(formatShare({ share: 0, percent: 0 })).toBe("0%");
  });
});

describe("wholePercents", () => {
  it("always totals 100 using the largest remainders", () => {
    // Plain rounding gives 33 + 33 + 33 = 99 for thirds and 63 + 21 + 17 = 101
    // for 62.5/21.25/16.25.
    expect(wholePercents([1 / 3, 1 / 3, 1 / 3])).toEqual([34, 33, 33]);
    expect(wholePercents([0.625, 0.2125, 0.1625])).toEqual([63, 21, 16]);
    expect(wholePercents([0.994, 0.006])).toEqual([99, 1]);
    expect(wholePercents([0, 0])).toEqual([0, 0]);
  });

  it("keeps every question's segments at 100% in a breakdown", () => {
    const tasks = [4_000, 1_300, 1_100].map((ms, index) => ({
      startedAt: 0,
      endedAt: ms,
      sections: [{ sectionName: "Type", value: ["A", "B", "C"][index]!, sectionType: "radio" }],
    }));
    const [question] = timeBreakdown(tasks);
    expect(question!.segments.reduce((sum, segment) => sum + segment.percent, 0)).toBe(100);
  });
});

// ── Properties ──────────────────────────────────────────────────────────────

const questionTypes = { Activity: "radio", "Value added": "boolean", Notes: "textInput" } as const;

const GeneratedTask = Schema.Struct({
  durationMs: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 10_000_000 })),
  timed: Schema.Boolean,
  answers: Schema.Array(
    Schema.Struct({
      question: Schema.Literals(["Activity", "Value added", "Notes"]),
      value: Schema.Literals(["", "  ", "Walk", "Wait", "Setup", "true", "false"]),
    }),
  ),
});

const toTask = (generated: typeof GeneratedTask.Type) =>
  task(
    generated.durationMs,
    generated.answers.map(({ question, value }) =>
      section(question, questionTypes[question], value),
    ),
    generated.timed ? 0 : null,
  );

describe("timeBreakdown properties", () => {
  it.prop(
    "accounts for each question's time exactly once, in segments totalling 100%",
    { tasks: Schema.Array(GeneratedTask) },
    ({ tasks }) => {
      const breakdown = timeBreakdown(tasks.map(toTask));
      // Every choice question answered at least once in a timed task, by
      // occurrence, with time to show; derived without the implementation.
      const expectedKeys = new Set<string>();
      const totals = new Map<string, number>();
      for (const t of tasks.filter((candidate) => candidate.timed)) {
        const seen = new Map<string, number>();
        for (const { question, value } of t.answers) {
          const occurrence = seen.get(question) ?? 0;
          seen.set(question, occurrence + 1);
          if (question === "Notes") continue;
          const key = `${question}#${occurrence}`;
          totals.set(key, (totals.get(key) ?? 0) + t.durationMs);
          if (value.trim() !== "") expectedKeys.add(key);
        }
      }
      expect(new Set(breakdown.map((question) => question.key))).toEqual(
        new Set([...expectedKeys].filter((key) => totals.get(key)! > 0)),
      );
      for (const question of breakdown) {
        // Expected total, computed without the implementation: every timed task
        // that has this occurrence of the question contributes its duration.
        const [name, occurrence] = question.key.split("#") as [string, string];
        const expectedMs = tasks
          .filter((t) => t.timed)
          .filter((t) => t.answers.filter((a) => a.question === name).length > Number(occurrence))
          .reduce((total, t) => total + t.durationMs, 0);
        expect(question.totalMs).toBe(expectedMs);
        expect(question.segments.reduce((total, s) => total + s.durationMs, 0)).toBe(expectedMs);
        expect(question.segments.reduce((total, s) => total + s.percent, 0)).toBe(100);
      }
      // Typed answers never get a breakdown.
      expect(breakdown.some((question) => question.question === "Notes")).toBe(false);
    },
  );

  it.prop(
    "rounds to whole percents that total 100 and stay within one point of the exact share",
    {
      shares: Schema.Array(
        Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })),
      ).check(Schema.isMinLength(1)),
    },
    ({ shares }) => {
      const total = shares.reduce((sum, share) => sum + share, 0);
      const percents = wholePercents(shares);
      if (total === 0) {
        expect(percents.every((percent) => percent === 0)).toBe(true);
        return;
      }
      expect(percents.reduce((sum, percent) => sum + percent, 0)).toBe(100);
      percents.forEach((percent, index) => {
        expect(Math.abs(percent - (shares[index]! / total) * 100)).toBeLessThan(1);
      });
    },
  );
});
