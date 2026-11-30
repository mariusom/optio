// Optio's own Oxlint rules for Effect UI views and updates: keyed rows and a
// pure update. Effect UI ships no lint plugin. See docs/development.md.

import { definePlugin, defineRule } from "vite-plus/lint/plugins";

/** Elements a mapped list renders once per row. */
const ROW_TAGS = new Set(["li", "div", "tr", "article", "section"]);

/** Browser state an update must not read or change; Commands and Subscriptions do. */
const BROWSER_GLOBALS = new Set([
  "document",
  "window",
  "navigator",
  "location",
  "history",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "performance",
  "matchMedia",
  "fetch",
  "crypto",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
]);

const isIdentifier = (node, name) =>
  node?.type === "Identifier" && (name === undefined || node.name === name);

const propertyName = (node) =>
  node?.type === "MemberExpression" && !node.computed ? node.property.name : undefined;

/** Effect modules whose `map` transforms one value, not a list. */
const SINGLE_VALUE_MODULES = new Set(["Option", "Effect", "Stream", "Result", "Exit", "Match"]);

/** `xs.map(f)` and `Array.map(xs, f)`: the arrow callback, if any. */
const mapCallback = (call) => {
  if (call.type !== "CallExpression" || propertyName(call.callee) !== "map") return undefined;
  if (isIdentifier(call.callee.object) && SINGLE_VALUE_MODULES.has(call.callee.object.name))
    return undefined;
  return call.arguments.find((argument) => argument.type === "ArrowFunctionExpression");
};

/** Does `node` (any AST value) contain `name.id`? */
const referencesId = (node, name) => {
  if (Array.isArray(node)) return node.some((child) => referencesId(child, name));
  if (node === null || typeof node !== "object") return false;
  if (isIdentifier(node.object, name) && propertyName(node) === "id") return true;
  return Object.entries(node).some(([key, child]) => key !== "parent" && referencesId(child, name));
};

/** Does `node` contain an identifier called `name`? */
const usesName = (node, name) => {
  if (Array.isArray(node)) return node.some((child) => usesName(child, name));
  if (node === null || typeof node !== "object") return false;
  if (isIdentifier(node, name)) return true;
  return Object.entries(node).some(([key, child]) => key !== "parent" && usesName(child, name));
};

const returnedExpression = (callback) => {
  if (callback.body.type !== "BlockStatement") return callback.body;
  return callback.body.body.findLast((statement) => statement.type === "ReturnStatement")?.argument;
};

/** For a builder chain such as `h.li.class("x").key(id)`: its tag and method names. */
const builderChain = (expression) => {
  const methods = [];
  let node = expression;
  while (node?.type === "CallExpression" || node?.type === "MemberExpression") {
    if (node.type === "CallExpression") node = node.callee;
    else if (isIdentifier(node.object, "h")) return { tag: propertyName(node), methods };
    else {
      methods.push(propertyName(node));
      node = node.object;
    }
  }
  return undefined;
};

const keyedMappedRows = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Key every mapped row that has a Model identifier." },
    messages: {
      unkeyed:
        "This row maps an item with an `id` but has no `.key(...)`. When the list reorders or loses a row, Effect UI patches surviving rows in place and their handlers can act on the wrong item. Chain `.key(item.id)`.",
    },
  },
  create: (context) => ({
    CallExpression(node) {
      const callback = mapCallback(node);
      const [item] = callback?.params ?? [];
      if (!isIdentifier(item) || !referencesId(callback.body, item.name)) return;
      const chain = builderChain(returnedExpression(callback));
      if (chain === undefined || !ROW_TAGS.has(chain.tag) || chain.methods.includes("key")) return;
      context.report({ node: returnedExpression(callback), messageId: "unkeyed" });
    },
  }),
});

/** A map callback's index parameter: the row's position. */
const indexParam = (node) => {
  const [, index] = node.params;
  return node.parent !== undefined && mapCallback(node.parent) === node && isIdentifier(index)
    ? index.name
    : undefined;
};

/** `.key(x)` or `{ key: x }`: the key expression, if `node` is one. */
const keyExpression = (node) => {
  if (node.type === "CallExpression" && propertyName(node.callee) === "key")
    return node.arguments[0];
  if (node.type === "Property" && !node.computed && isIdentifier(node.key, "key"))
    return node.value;
  return undefined;
};

const noIndexViewKeys = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Key rows by a Model identifier, never by their position." },
    messages: {
      indexKey:
        "`{{name}}` is the row's position, which shifts when the list changes, so another row would take this row's state. Key it by a stable identifier from the Model.",
    },
  },
  create: (context) => {
    const indexNames = [];
    return {
      ArrowFunctionExpression: (node) => indexNames.push(indexParam(node)),
      "ArrowFunctionExpression:exit": () => indexNames.pop(),
      "CallExpression, Property"(node) {
        const key = keyExpression(node);
        if (key === undefined) return;
        const name = indexNames.find((index) => index !== undefined && usesName(key, index));
        if (name !== undefined)
          context.report({ node: key, messageId: "indexKey", data: { name } });
      },
    };
  },
});

const pureUpdate = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Keep update free of browser state." },
    messages: {
      browserGlobal:
        "Update must be a pure function of the Model and the message. Read or change `{{name}}` in a Command or Subscription and send the result as a message.",
    },
  },
  create: (context) => ({
    "Program:exit"() {
      for (const reference of context.sourceCode.scopeManager.globalScope.through) {
        const { name } = reference.identifier;
        if (BROWSER_GLOBALS.has(name))
          context.report({
            node: reference.identifier,
            messageId: "browserGlobal",
            data: { name },
          });
      }
    },
    MemberExpression(node) {
      const name = propertyName(node);
      if (isIdentifier(node.object, "globalThis") && BROWSER_GLOBALS.has(name))
        context.report({ node, messageId: "browserGlobal", data: { name } });
    },
  }),
});

export default definePlugin({
  meta: { name: "optio" },
  rules: {
    "keyed-mapped-rows": keyedMappedRows,
    "no-index-view-keys": noIndexViewKeys,
    "pure-update": pureUpdate,
  },
});
