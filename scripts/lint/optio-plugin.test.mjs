import { describe, it } from "vite-plus/test";
import { RuleTester } from "vite-plus/lint/plugins-dev";

import plugin from "./optio-plugin.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester();
const ts = (code) => ({ code, filename: "view.ts" });

tester.run("keyed-mapped-rows", plugin.rules["keyed-mapped-rows"], {
  valid: [
    ts("Array.map(rows, (row) => h.li.key(row.id).children(row.name))"),
    ts("rows.map((row) => h.li.class('x').key(row.id).on('click', Clicked({ id: row.id })))"),
    // A row without a Model identifier has no identity to lose.
    ts("Array.map(labels, (label) => h.li.children(label))"),
    // Options and inline text are patched by value; only row elements need keys.
    ts("Array.map(templates, (t) => h.option.attr('value', t.id).children(t.name))"),
    // Helpers take their key as an option.
    ts("Array.map(tasks, (task) => row({ key: task.id, title: task.name }, h))"),
    // Option.map and friends map one value, not a list.
    ts("Option.map(selected, (task) => h.div.children(task.id))"),
  ],
  invalid: [
    {
      ...ts("Array.map(rows, (row) => h.li.on('click', Clicked({ id: row.id })))"),
      errors: [{ messageId: "unkeyed" }],
    },
    {
      ...ts(
        "rows.map((row) => { const label = row.name; return h.div.class('x').children(row.id, label); })",
      ),
      errors: [{ messageId: "unkeyed" }],
    },
  ],
});

tester.run("no-index-view-keys", plugin.rules["no-index-view-keys"], {
  valid: [
    ts("Array.map(rows, (row, index) => h.li.key(row.id).children(`${index + 1}`))"),
    ts("Array.map(rows, (row) => row({ key: row.id }, h))"),
    // Outside a map callback a variable called index is not a position.
    ts("const index = 'a'; h.li.key(index)"),
  ],
  invalid: [
    {
      ...ts("Array.map(rows, (row, index) => h.li.key(index))"),
      errors: [{ messageId: "indexKey", data: { name: "index" } }],
    },
    {
      ...ts("rows.map((row, i) => row({ key: `row-${i}` }, h))"),
      errors: [{ messageId: "indexKey", data: { name: "i" } }],
    },
    {
      // Nested maps: the inner key still uses the outer row's position.
      ...ts("rows.map((row, i) => row.cells.map((cell) => h.td.key(`${i}-${cell.id}`)))"),
      errors: [{ messageId: "indexKey", data: { name: "i" } }],
    },
  ],
});

tester.run("pure-update", plugin.rules["pure-update"], {
  valid: [
    ts("const location = model.route; export const next = () => location._tag"),
    ts("export const handler = (window: number) => window + 1"),
    ts("export const handler = (model) => ({ model, commands: [Focus.make({ id: 'x' })] })"),
  ],
  invalid: [
    {
      ...ts("export const handler = (model) => ({ ...model, title: document.title })"),
      errors: [{ messageId: "browserGlobal", data: { name: "document" } }],
    },
    {
      ...ts("export const handler = () => localStorage.getItem('theme')"),
      errors: [{ messageId: "browserGlobal", data: { name: "localStorage" } }],
    },
    {
      ...ts("export const handler = () => globalThis.navigator.onLine"),
      errors: [{ messageId: "browserGlobal", data: { name: "navigator" } }],
    },
  ],
});
