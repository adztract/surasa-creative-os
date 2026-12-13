const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = readFileSync(resolve(__dirname, "../ui/launcher.js"), "utf8");

async function startLauncher(invoke) {
  const status = { textContent: "" };
  let click;
  const button = {
    disabled: true,
    addEventListener(type, listener) {
      assert.equal(type, "click");
      click = listener;
    },
  };
  const document = {
    querySelector(selector) {
      return selector === "#open-workspace" ? button : status;
    },
  };
  const window = invoke ? { __TAURI__: { core: { invoke } } } : {};
  vm.runInNewContext(source, { document, window });
  await new Promise((done) => setImmediate(done));
  return { button, status, click };
}

test("keeps the launcher closed in an ordinary browser", async () => {
  const launcher = await startLauncher();
  assert.equal(launcher.button.disabled, true);
  assert.match(launcher.status.textContent, /installed desktop launcher/);
});

test("reports the configured mode and opens the fixed native command", async () => {
  const calls = [];
  const launcher = await startLauncher(async (command) => {
    calls.push(command);
    if (command === "workspace_mode") return "Private deployment";
  });
  assert.equal(launcher.status.textContent, "Private deployment");
  assert.equal(launcher.button.disabled, false);
  await launcher.click();
  assert.deepEqual(calls, ["workspace_mode", "open_workspace"]);
  assert.match(launcher.status.textContent, /opened in your browser/);
  assert.equal(launcher.button.disabled, false);
});

test("shows a failed open and allows a retry", async () => {
  const launcher = await startLauncher(async (command) => {
    if (command === "workspace_mode") return "AI Studio preview";
    throw "The system browser could not be opened.";
  });
  await launcher.click();
  assert.match(launcher.status.textContent, /could not be opened/);
  assert.equal(launcher.button.disabled, false);
});

test("keeps an invalid deployment disabled", async () => {
  const launcher = await startLauncher(async () => {
    throw "Workspace address is invalid.";
  });
  assert.match(launcher.status.textContent, /invalid/);
  assert.equal(launcher.button.disabled, true);
});
