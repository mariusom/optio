import { HtmlLocator } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, expect, it } from "vite-plus/test";

import { init, update, type Model } from "../main";
import { Message } from "../messages";
import { appScene } from "./appScene";

// A store read that was started for one page can be delivered after the route
// has moved to another item. These results, including a late "not found",
// must not replace or close the item on screen.

const sessionDetail = (id: string, sessionName: string) => ({
  id,
  sessionName,
  templateName: "Study",
  startedAt: 1_700_000_000_000,
  endedAt: 1_700_000_060_000,
  taskCount: 0,
  tasks: [],
});

const template = (id: string, name: string) => ({ id, name, isDefault: false, fields: [] });

/** Opens `first`, then moves to `second`, the way following a link does. */
const movedTo = (first: string, second: Message) => update(init(first).model, second).model;

/** Applies a late result, asserting it asks for no navigation. */
const late = (model: Model, message: Message) => {
  const result = update(model, message);
  expect(result.commands ?? []).toEqual([]);
  return result.model;
};

describe("late store results", () => {
  const sessionOpen = update(
    movedTo(
      "#/history/s1",
      Message.GotRoute({ route: { _tag: "SessionDetail", sessionId: "s2" } }),
    ),
    Message.GotHistoryDetail({ sessionId: "s2", detail: sessionDetail("s2", "Current") }),
  ).model;

  it.each([
    ["an earlier session's detail", sessionDetail("s1", "Old")],
    ["an earlier session's not found", null],
  ])("keeps the open session when %s arrives late", (_, detail) => {
    appScene(late(sessionOpen, Message.GotHistoryDetail({ sessionId: "s1", detail })))
      .expect(HtmlLocator.role("heading", { name: "Current" }))
      .toExist()
      .expect(Locator.text("Old"))
      .toBeAbsent();
  });

  const templateOpen = update(
    movedTo(
      "#/templates/t1",
      Message.GotRoute({ route: { _tag: "TemplateEditor", templateId: "t2" } }),
    ),
    Message.GotTemplateDetail({ templateId: "t2", template: template("t2", "Current") }),
  ).model;

  it.each([
    ["an earlier template", template("t1", "Old")],
    ["an earlier template's not found", null],
  ])("keeps the open template editor when %s arrives late", (_, stale) => {
    appScene(late(templateOpen, Message.GotTemplateDetail({ templateId: "t1", template: stale })))
      .expect(HtmlLocator.role("textbox", { name: "Name" }))
      .toHaveValue("Current")
      .expect(Locator.text("Template not found."))
      .toBeAbsent();
  });
});
