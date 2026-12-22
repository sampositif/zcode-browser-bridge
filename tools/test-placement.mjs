#!/usr/bin/env node
// Checks where the bridge's "tabs.create" opens its tab, with the service worker loaded over Chrome API stubs.
//
// Usage: node tools/test-placement.mjs
//
// Runs extension/ (patched) and, when the official folder is reachable, the stock extension as a control, so a
// passing patched run proves the patch and not a stub that accepts anything. Nothing reaches Chrome or ZCode.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const patchedDir = join(projectRoot, "extension");
const officialDir = process.env.LOCALAPPDATA
  ? join(process.env.LOCALAPPDATA, "Programs", "ZCode", "resources", "chrome-extension")
  : undefined;

const NOOP_EVENT = { addListener() {} };

function stubChrome(log) {
  const tab = { id: 42, windowId: 7, url: "about:blank", title: "", active: true, groupId: -1, status: "complete" };
  return {
    alarms: { create: async () => {}, onAlarm: NOOP_EVENT },
    debugger: { onEvent: NOOP_EVENT, onDetach: NOOP_EVENT, getTargets: async () => [], detach: async () => {} },
    runtime: {
      getManifest: () => ({ version: "test" }),
      onMessage: NOOP_EVENT,
      onStartup: NOOP_EVENT,
      onInstalled: NOOP_EVENT,
    },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    storage: {
      local: { get: async () => ({}), set: async () => {} },
      session: { get: async () => ({}), set: async () => {} },
    },
    windows: {
      getLastFocused: async () => ({ id: 7, type: "normal" }),
      create: async (createData) => {
        log.push({ name: "windows.create", args: [createData] });
        return { id: 9, tabs: [{ ...tab, id: 41, windowId: 9 }] };
      },
      get: async () => {
        throw new Error("no stored ZCode window");
      },
      update: async () => {},
    },
    tabs: {
      onRemoved: NOOP_EVENT,
      onUpdated: NOOP_EVENT,
      create: async (createData) => {
        log.push({ name: "tabs.create", args: [createData] });
        return { ...tab };
      },
      get: async (id) => ({ ...tab, id }),
      query: async () => [{ ...tab }],
      update: async () => ({}),
      remove: async () => {},
      group: async (options) => {
        log.push({ name: "tabs.group", args: [options] });
        tab.groupId = 99;
        return 99;
      },
      ungroup: async () => {},
    },
    tabGroups: {
      get: async () => {
        throw new Error("no stored ZCode group");
      },
      update: async () => {},
    },
  };
}

async function tabCreateCalls(extensionDir) {
  const log = [];
  globalThis.chrome = stubChrome(log);
  // Offline: the bridge probe fails, so no connection to a real ZCode Desktop is attempted.
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  const source = `${readFileSync(join(extensionDir, "service-worker.js"), "utf8")}\nexport { dispatch };\n`;
  const workDir = mkdtempSync(join(tmpdir(), "zcode-bridge-test-"));
  const moduleFile = join(workDir, "service-worker.mjs");
  writeFileSync(moduleFile, source);
  try {
    const { dispatch } = await import(pathToFileURL(moduleFile).href);
    await dispatch(47821, "tabs.create", {});
    return log;
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

function check(label, log, expected) {
  const names = log.map((entry) => entry.name).join(", ");
  const ok = names === expected;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${names || "(no call)"}`);
  return ok;
}

let passed = true;
const patched = await tabCreateCalls(patchedDir);
passed = check("patched   (current window)", patched, "tabs.create, tabs.group") && passed;
const createdTab = patched.find((entry) => entry.name === "tabs.create")?.args[0];
const inCurrentWindow = createdTab?.windowId === 7 && createdTab?.active === true;
console.log(`${inCurrentWindow ? "PASS" : "FAIL"} patched tab created in window 7 as active`);
passed = inCurrentWindow && passed;
const grouped = patched.find((entry) => entry.name === "tabs.group")?.args[0];
const groupInSameWindow = grouped?.createProperties?.windowId === 7;
console.log(`${groupInSameWindow ? "PASS" : "FAIL"} patched group created in window 7`);
passed = groupInSameWindow && passed;

if (officialDir && existsSync(join(officialDir, "manifest.json"))) {
  passed = check("stock     (control, dedicated window)", await tabCreateCalls(officialDir), "windows.create, tabs.group") && passed;
} else {
  console.log("SKIP stock control: official folder not found");
}

// The service worker schedules its own reconnects, so the process would not exit on its own.
process.exit(passed ? 0 : 1);
