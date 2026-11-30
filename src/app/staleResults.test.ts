import { describe, expect, it } from "vite-plus/test";

import { init, update } from "../main";
import { Message } from "../messages";

// A store read that was started for one page can be delivered after the route
// has moved to another item. These results must not replace the open item.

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

describe("late store results", () => {
  it("keeps the open session when an earlier session's detail arrives late", () => {
    const open = update(
      init("#/history/s2").model,
      Message.GotHistoryDetail({ detail: sessionDetail("s2", "Current") }),
    ).model;
    const late = update(open, Message.GotHistoryDetail({ detail: sessionDetail("s1", "Old") }));
    expect(late.model.selectedHistorySession).toMatchObject({ id: "s2", sessionName: "Current" });
    expect(late.model.editHistoryNameInput).toBe("Current");
  });

  it("keeps the open template editor when an earlier template arrives late", () => {
    const open = update(
      init("#/templates/t2").model,
      Message.GotTemplateDetail({ template: template("t2", "Current") }),
    ).model;
    const late = update(open, Message.GotTemplateDetail({ template: template("t1", "Old") }));
    expect(late.model.editor).toMatchObject({ id: "t2", name: "Current" });
  });
});
