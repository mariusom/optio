import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

// These component tests exercise real views, messages and the production update
// machine. The store is not opened: command execution and store
// notifications are replaced at the boundary, not the view or keyboard handlers.
import { init, update } from "../../../main";
import { mountView, type Mounted } from "../../../app/testMount";
import { Message } from "../../../messages";
import { sessionView } from "./sessionView";
import type { RunnerState } from "./runner";
import { looks } from "../../theme";
import "../../../index.css";

vi.mock("../../../store/client", () => ({ getStore: vi.fn() }));

const runnerFixture = (value: string, override: Partial<RunnerState> = {}): RunnerState => ({
  sessionId: "session",
  templateName: "Keyboard study",
  sessionName: "Keyboard accessibility",
  startedAt: 0,
  now: 0,
  currentTaskId: "task",
  completedCount: 0,
  focusedSectionId: null,
  showTaskList: false,
  showSidebar: true,
  showEndConfirm: false,
  lastError: null,
  fieldWrites: { revision: 0, pending: [] },
  announcement: null,
  tasks: [
    {
      id: "task",
      orderIndex: 1,
      endDate: null,
      isBeingEdited: false,
      sections: [
        {
          id: "activity",
          taskId: "task",
          name: "Activity",
          kind: "radio",
          isRequired: true,
          defaultValue: "",
          sortOrder: 0,
          options: ["Observe", "Assist", "Document"],
          exclusiveOptions: [],
          value,
          startDate: null,
        },
        {
          id: "notes",
          taskId: "task",
          name: "Notes",
          kind: "textInput",
          isRequired: false,
          defaultValue: "",
          sortOrder: 1,
          options: [],
          exclusiveOptions: [],
          value: "",
          startDate: null,
        },
        {
          id: "enabled",
          taskId: "task",
          name: "Enabled flag",
          kind: "boolean",
          isRequired: false,
          defaultValue: "false",
          sortOrder: 2,
          options: [],
          exclusiveOptions: [],
          value: "false",
          startDate: null,
        },
      ],
    },
  ],
  ...override,
});

let mounted: Mounted | undefined;
let container: HTMLDivElement;
const changes: Array<{ taskFieldId: string; value: string }> = [];

type FrameTree = Readonly<{
  frame: Readonly<{ url: string; id: string }>;
  childFrames?: ReadonlyArray<FrameTree>;
}>;
type AxNode = Readonly<{ ignored: boolean; name?: Readonly<{ value?: string }> }>;
type CdpClient = Readonly<{ send: (method: string, parameters?: object) => Promise<unknown> }>;

const findFrame = (tree: FrameTree): string | undefined =>
  tree.frame.url === window.location.href
    ? tree.frame.id
    : tree.childFrames?.map(findFrame).find(Boolean);

/** The open task's row, named by its visible text ("Task 1 … Recording"). */
const isTaskOneRecording = (name: string | undefined) => /^Task 1\b.*Recording$/.test(name ?? "");

const accessibleTaskNames = async () => {
  const client = cdp() as unknown as CdpClient;
  const { frameTree } = (await client.send("Page.getFrameTree")) as { frameTree: FrameTree };
  const frameId = findFrame(frameTree);
  expect(frameId).toBeDefined();
  const { nodes } = (await client.send("Accessibility.getFullAXTree", { frameId })) as {
    nodes: ReadonlyArray<AxNode>;
  };
  return nodes.filter((node) => !node.ignored).map((node) => node.name?.value);
};

const mount = async (
  width: number,
  value = "Observe",
  runnerOverride: Partial<RunnerState> = {},
) => {
  await page.viewport(width, 900);
  container = document.createElement("div");
  container.id = `runner-test-${crypto.randomUUID()}`;
  container.style.height = "900px";
  document.body.append(container);
  changes.length = 0;
  const model = init("#/session/session").model;
  mounted = await mountView({
    model: { ...model, runner: runnerFixture(value, runnerOverride) },
    view: (current, h) =>
      h.div.class("app-shell focus-workspace h-full").children(sessionView(current, h)),
    container,
    subscriptions: ["focusedSectionScroll", "currentTaskScroll"],
    update: (current, message: Message) => {
      const result = update(current, message);
      if (message._tag !== "ChangedFieldValue") return result;
      changes.push({ taskFieldId: message.taskFieldId, value: message.value });
      // Typed answers wait for a pause; first answers and choices write at once.
      const write = expect.objectContaining({
        name: "UpdateFieldValues",
        args: { writes: [{ taskFieldId: message.taskFieldId, value: message.value }] },
      });
      expect([[], [write]]).toContainEqual(result.commands ?? []);
      // Simulate the store snapshot that would follow the emitted write command.
      const runner = result.model.runner!;
      return update(
        result.model,
        Message.GotRunnerData({
          data: {
            ...runner,
            tasks: runner.tasks.map((task) => ({
              ...task,
              sections: task.sections.map((section) =>
                section.id === message.taskFieldId ? { ...section, value: message.value } : section,
              ),
            })),
          },
        }),
      );
    },
  });
  await expect.element(page.getByRole("radiogroup", { name: "Activity" })).toBeVisible();
};

afterEach(async () => {
  await mounted?.dispose();
  mounted = undefined;
  container?.remove();
  vi.restoreAllMocks();
});

describe.each([390, 820, 1440])("runner keyboard at %ipx", (width) => {
  it.each([true, false])(
    "wraps long labels and focuses their input (sidebar %s)",
    async (showSidebar) => {
      const name = "ManufacturingWorkstationIdentificationNumber";
      const task = runnerFixture("Observe").tasks[0]!;
      await mount(width, "Observe", {
        showSidebar,
        tasks: [
          {
            ...task,
            sections: task.sections.map((section) =>
              section.id === "notes" ? { ...section, name, isRequired: true } : section,
            ),
          },
        ],
      });
      const scope = width < 768 ? "mobile" : "tablet";
      const input = document.querySelector<HTMLInputElement>(`#${scope}-answer-notes`)!;
      const label = document.querySelector<HTMLLabelElement>(`label[for="${input.id}"]`)!;
      const range = document.createRange();
      range.selectNodeContents(label);
      const bounds = label.getBoundingClientRect();
      for (const rect of range.getClientRects()) {
        expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
        expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
      }
      // Phones stack the label above the field, like every other question.
      if (width < 768) expect(bounds.bottom).toBeLessThanOrEqual(input.getBoundingClientRect().top);
      else expect(bounds.right).toBeLessThan(input.getBoundingClientRect().left);
      expect(input.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      await userEvent.click(label);
      await expect.element(page.getByRole("textbox", { name, exact: true })).toHaveFocus();
      expect(document.activeElement).toBe(input);
      await page.getByRole("button", { name: `Next: ${name}` }).click();
      await expect.element(page.getByRole("textbox", { name, exact: true })).toHaveFocus();
      expect(changes).toEqual([]);
      await userEvent.keyboard("Done");
      await expect.element(page.getByRole("button", { name: "Record task" })).toBeEnabled();
      await expect
        .element(page.getByRole("button", { name: `Next: ${name}` }))
        .not.toBeInTheDocument();
    },
  );

  it("uses unique IDs, visible scroll targets and labelled Yes/No states", async () => {
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    const scrollTargets = () => scroll.mock.contexts.map((element) => (element as Element).id);
    await mount(width);
    const scope = width < 768 ? "mobile" : "tablet";
    await expect.poll(scrollTargets).toContain(`${scope}-formTop`);
    const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
    expect(ids).toContain(`${scope}-enabled`);
    expect(new Set(ids).size).toBe(ids.length);
    await page
      .getByRole("radiogroup", { name: "Activity" })
      .getByText("Assist", { exact: true })
      .click();
    await expect.poll(scrollTargets).toContain(`${scope}-notes`);
    expect(scrollTargets().every((id) => id.startsWith(`${scope}-`))).toBe(true);
    const group = page.getByRole("radiogroup", { name: "Enabled flag" });
    await group.getByText("Yes", { exact: true }).click();
    await expect.poll(() => changes.at(-1)).toEqual({ taskFieldId: "enabled", value: "true" });
    await expect.element(group.getByRole("radio", { name: "Yes", exact: true })).toBeChecked();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(group.getByRole("radio", { name: "No", exact: true })).toBeChecked();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(group.getByRole("radio", { name: "Unanswered" })).toBeChecked();
    await expect.poll(() => changes.at(-1)).toEqual({ taskFieldId: "enabled", value: "" });
  });

  it.each(["Assist", ""])(
    "native group wraps, updates and has one tab stop (initial %s)",
    async (initial) => {
      await mount(width, initial);
      const scope = width < 768 ? "mobile" : "tablet";
      const radio = (value: string) =>
        document.querySelector<HTMLInputElement>(
          `input[name="${scope}-activity"][value="${value}"]`,
        )!;
      await page.getByRole("textbox", { name: "Notes" }).click();
      await userEvent.tab({ shift: true });
      if (initial !== "") expect(document.activeElement).toBe(radio(initial));
      else expect(document.activeElement?.getAttribute("name")).toBe(`${scope}-activity`);
      await userEvent.tab({ shift: true });
      expect(document.activeElement?.getAttribute("type")).not.toBe("radio");
      await userEvent.tab();
      if (initial !== "") expect(document.activeElement).toBe(radio(initial));
      else expect(document.activeElement?.getAttribute("name")).toBe(`${scope}-activity`);
      await userEvent.tab();
      await expect.element(page.getByRole("textbox", { name: "Notes" })).toHaveFocus();
      radio("Observe").focus();
      await userEvent.keyboard(" ");
      await expect.poll(() => changes.at(-1)?.value).toBe("Observe");
      for (const [key, value] of [
        ["ArrowRight", "Assist"],
        ["ArrowDown", "Document"],
        ["ArrowRight", "Observe"],
        ["ArrowLeft", "Document"],
        ["ArrowUp", "Assist"],
        ["ArrowUp", "Observe"],
      ]) {
        await userEvent.keyboard(`{${key}}`);
        await expect.poll(() => changes.at(-1)).toEqual({ taskFieldId: "activity", value });
        await expect.poll(() => document.activeElement).toBe(radio(value!));
        expect(radio(value!).checked).toBe(true);
        expect(document.querySelectorAll(`input[name="${scope}-activity"]:checked`)).toHaveLength(
          1,
        );
        // Native selection happens immediately; the hidden copy follows the next render.
        // Both responsive groups must keep the same checked answer after it commits.
        await expect
          .poll(() =>
            [
              ...document.querySelectorAll<HTMLInputElement>('input[name$="-activity"]:checked'),
            ].map((input) => input.value),
          )
          .toEqual([value, value]);
      }
      await userEvent.tab();
      await expect.element(page.getByRole("textbox", { name: "Notes" })).toHaveFocus();
      await userEvent.tab({ shift: true });
      expect(document.activeElement).toBe(radio("Observe"));
      await userEvent.tab({ shift: true });
      expect(document.activeElement?.getAttribute("type")).not.toBe("radio");
    },
  );
});

describe.each([390, 1184])("choice grids at %ipx", (width) => {
  it("uses equal tiles and keeps exclusive selection reversible", async () => {
    const task = runnerFixture("").tasks[0]!;
    await mount(width, "", {
      tasks: [
        {
          ...task,
          sections: [
            {
              ...task.sections[0]!,
              options: [
                "Value-added",
                "Inspection",
                "Station 3",
                "Station 4",
                "Station 5",
                "Rework",
              ],
            },
            {
              ...task.sections[1]!,
              kind: "checkbox",
              name: "Tools",
              options: ["Torque driver", "Scanner", "None"],
              exclusiveOptions: ["None"],
              value: "Torque driver,Scanner",
            },
          ],
        },
      ],
    });
    const grid = page.getByRole("radiogroup", { name: "Activity" }).element();
    const tiles = [...grid.children].map((e) => e.getBoundingClientRect());
    expect(tiles.filter((r) => r.y === tiles[0]!.y)).toHaveLength(width === 390 ? 2 : 4);
    for (const tile of [...grid.children].slice(0, 2)) {
      const word = tile.querySelector(".inline-block")!;
      expect(word.getBoundingClientRect().height).toBeLessThan(20);
    }
    expect(
      Math.max(...tiles.map((r) => r.width)) - Math.min(...tiles.map((r) => r.width)),
    ).toBeLessThan(1);
    expect(new Set(tiles.map((r) => r.height)).size).toBe(1);
    expect(tiles[0]!.height).toBeGreaterThanOrEqual(44);
    expect(grid.scrollWidth).toBeLessThanOrEqual(grid.clientWidth);
    expect(grid.getAttribute("aria-required")).toBe("true");
    const tools = page.getByRole("group", { name: "Tools" });
    const none = tools.getByRole("checkbox", { name: "None", exact: true });
    await none.click();
    await expect.element(none).toBeChecked();
    await expect.element(tools.getByRole("checkbox", { name: "Torque driver" })).not.toBeChecked();
    await expect.element(tools.getByRole("checkbox", { name: "Scanner" })).not.toBeChecked();
    // The caption is visible on touch screens; the accessible name stays "None".
    expect(none.element().textContent).toBe("NoneClears others");
    expect(none.element().querySelector('[data-slot="exclusive-hint"] svg')).not.toBeNull();
    expect(none.element().getAttribute("aria-description")).toContain("clears all other choices");
    await tools.getByRole("checkbox", { name: "Scanner" }).click();
    await expect.element(none).not.toBeChecked();
    await expect.element(tools.getByRole("checkbox", { name: "Scanner" })).toBeChecked();
  });
});

/** Relative luminance of any CSS colour, resolved by the browser through a canvas. */
const luminanceOf = (color: string) => {
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const channels = Array.from(context.getImageData(0, 0, 1, 1).data.subarray(0, 3), (value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
};
const contrastOf = (front: string, back: string) => {
  const [high, low] = [luminanceOf(front), luminanceOf(back)].toSorted((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
};

// Looks that fill a selected answer rescope --primary inside it; the check
// mark must follow, or it disappears into its box (WCAG 1.4.11, 3:1).
describe.each(looks)("selected answer indicators in %s", (look) => {
  afterEach(() => {
    delete document.documentElement.dataset.look;
    delete document.documentElement.dataset.accent;
    document.documentElement.classList.remove("dark");
  });

  it.each([false, true])("keep the check mark visible (dark %s)", async (dark) => {
    // As the app sets them: Shopfloor's selected-answer rule keys on the default accent.
    document.documentElement.dataset.look = look;
    document.documentElement.dataset.accent = "default";
    document.documentElement.classList.toggle("dark", dark);
    const task = runnerFixture("Observe").tasks[0]!;
    await mount(390, "Observe", {
      tasks: [
        {
          ...task,
          sections: [
            task.sections[0]!,
            {
              ...task.sections[1]!,
              kind: "checkbox",
              name: "Tools",
              options: ["Scanner"],
              value: "Scanner",
            },
          ],
        },
      ],
    });
    const checked = page.getByRole("checkbox", { name: "Scanner" });
    await expect.element(checked).toBeChecked();
    const box = getComputedStyle(checked.element().querySelector("span[aria-hidden]")!);
    expect(contrastOf(box.color, box.backgroundColor)).toBeGreaterThanOrEqual(3);
  });
});

describe.each([390, 820])("runner actions at %ipx", (width) => {
  it.each([0, 1])(
    "counts only %i recorded tasks and keeps the timer status concise",
    async (completedCount) => {
      const active = { ...runnerFixture("").tasks[0]!, orderIndex: completedCount + 1 };
      await mount(width, "", {
        completedCount,
        now: 59_000,
        tasks: [
          ...(completedCount !== 0
            ? [{ ...active, id: "done", orderIndex: 1, endDate: 1_000 }]
            : []),
          active,
        ],
      });
      const toggle = page.getByRole("button", {
        name: width < 768 ? /show task list$/ : /collapse sidebar$/,
      });
      await expect.element(toggle).toBeVisible();
      // The visible label is part of the accessible name (WCAG 2.5.3).
      const visible = `${completedCount} ${completedCount === 1 ? "task" : "tasks"}`;
      expect(toggle.element().textContent).toBe(visible);
      expect(toggle.element().getAttribute("aria-label")).toContain(visible);
      const header = toggle.element().closest("header")!;
      const timer = header.querySelector<HTMLElement>('[data-slot="timer"]')!;
      // The open task has no answer yet, so its clock has not started (not session time).
      expect(timer.textContent).toBe(`Task ${completedCount + 1}00:00`);
      expect(timer.closest("[aria-live]")).toBeNull();
      expect(timer.textContent).not.toContain("recorded");
      // The clock is large enough to read at a glance; the label stays small.
      const clock = [...timer.children].at(-1)!;
      expect(Number.parseFloat(getComputedStyle(clock).fontSize)).toBeGreaterThanOrEqual(24);
      const title = page.getByRole("heading", { name: "Keyboard accessibility" }).element();
      expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth);
    },
  );

  it("centers the title, with the task list toggle beside its panel and End right", async () => {
    await mount(width);
    const toggle = page
      .getByRole("button", { name: width < 768 ? /show task list$/ : /collapse sidebar$/ })
      .element()
      .getBoundingClientRect();
    const end = page
      .getByRole("button", { name: "End session", exact: true })
      .element()
      .getBoundingClientRect();
    const title = page
      .getByRole("heading", { name: "Keyboard accessibility" })
      .element()
      .getBoundingClientRect();
    // Phones open the task list from the left; larger screens toggle the right-hand panel.
    if (width < 768) expect(toggle.right).toBeLessThan(title.left);
    else expect(title.right).toBeLessThan(toggle.left);
    expect(Math.max(title.right, toggle.right)).toBeLessThan(end.left);
    // With the task panel docked, the title stays centred in the window, not in the form column.
    if (width >= 768) expect(Math.abs((title.left + title.right) / 2 - width / 2)).toBeLessThan(2);
    expect(Math.abs(toggle.y + toggle.height / 2 - end.y - end.height / 2)).toBeLessThan(1);
    expect(end.right).toBeLessThanOrEqual(width);
  });

  it("disables Record for a completed task that is not being edited", async () => {
    await mount(width, "Observe", taskOverride("Observe", 1_000, false));
    await expect.element(page.getByRole("button", { name: "Record task" })).toBeDisabled();
  });

  it("enables Save for a completed, filled task being edited", async () => {
    await mount(width, "Observe", taskOverride("Observe", 1_000, true));
    await expect.element(page.getByRole("button", { name: /Save/ })).toBeEnabled();
  });

  it("disables Save when an edited task is missing a required value", async () => {
    await mount(width, "", taskOverride("", 1_000, true));
    await expect.element(page.getByRole("button", { name: /Save/ })).toBeDisabled();
  });
});

const taskOverride = (value: string, endDate: number, isBeingEdited: boolean) => {
  const task = runnerFixture(value).tasks[0]!;
  return { tasks: [{ ...task, endDate, isBeingEdited }] } satisfies Partial<RunnerState>;
};

describe.each([820, 1440])("task sidebar at %ipx", (width) => {
  it("renders tasks newest-first regardless of store order", async () => {
    const current = { ...runnerFixture("Observe").tasks[0]!, orderIndex: 3 };
    await mount(width, "Observe", {
      completedCount: 2,
      tasks: [
        { ...current, id: "older", orderIndex: 1, endDate: 1000, sections: [] },
        current,
        { ...current, id: "recent", orderIndex: 2, endDate: 2000, sections: [] },
      ],
    });
    const sidebar = page.getByRole("complementary", { name: "Task navigation sidebar" });
    await expect.element(sidebar).toBeVisible();
    expect(
      [...sidebar.element().querySelectorAll("button")].map((button) =>
        button.getAttribute("aria-label") === null ? button.textContent : null,
      ),
    ).toEqual([
      expect.stringMatching(/^Task 3.*Recording$/),
      expect.stringMatching(/^Task 2.*Done$/),
      expect.stringMatching(/^Task 1.*Done$/),
    ]);
  });

  it("removes collapsed descendants from focus and accessibility, then restores them", async () => {
    await mount(width);
    const sidebar = document.querySelector<HTMLElement>("#runner-task-sidebar")!;
    const task = sidebar.querySelector<HTMLButtonElement>("button")!;
    const toggle = page.getByRole("button", { name: /collapse sidebar$/ });
    expect(toggle.element().getAttribute("aria-expanded")).toBe("true");
    expect(toggle.element().getAttribute("aria-controls")).toBe("runner-task-sidebar");
    await toggle.click();
    await expect.poll(() => sidebar.inert).toBe(true);
    expect(
      page
        .getByRole("button", { name: /expand sidebar$/ })
        .element()
        .getAttribute("aria-expanded"),
    ).toBe("false");
    expect((await accessibleTaskNames()).some(isTaskOneRecording)).toBe(false);
    expect(await accessibleTaskNames()).not.toContain("Task navigation sidebar");
    task.focus();
    expect(document.activeElement).not.toBe(task);
    await userEvent.tab();
    await expect
      .element(page.getByRole("button", { name: "End session", exact: true }))
      .toHaveFocus();
    await userEvent.tab();
    expect(document.activeElement?.getAttribute("type")).toBe("radio");
    await page.getByRole("button", { name: /expand sidebar$/ }).click();
    await expect.poll(() => sidebar.inert).toBe(false);
    // Chrome names the row from its content once the sidebar is laid out again.
    await expect
      .poll(async () => (await accessibleTaskNames()).some(isTaskOneRecording))
      .toBe(true);
    await expect
      .element(page.getByRole("complementary", { name: "Task navigation sidebar" }))
      .toBeVisible();
    // The sidebar column precedes the nav bar, so tabbing forward leaves it;
    // what matters is that its rows take focus again.
    task.focus();
    expect(document.activeElement).toBe(task);
    await expect.element(page.getByRole("button", { name: /collapse sidebar$/ })).toBeVisible();
  });
});
