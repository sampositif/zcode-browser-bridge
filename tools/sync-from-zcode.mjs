#!/usr/bin/env node
// Refreshes extension/ from the ZCode Desktop install and re-applies the local patch on top of it.
//
// Usage: node tools/sync-from-zcode.mjs [--from <path to the official chrome-extension folder>]
//
// The extension/ folder is what Chrome loads ("Load unpacked"), so it must stay a full copy of the official
// extension. A ZCode Desktop update replaces the official folder: re-run this script afterwards. When upstream
// changed around a patch anchor the script exits with code 1 and leaves the stock copy in extension/; fix the
// anchor below, run the script again, then commit.

import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const extensionDir = join(projectRoot, "extension");

function upstreamDir() {
  const flag = process.argv.indexOf("--from");
  if (flag !== -1 && process.argv[flag + 1]) return resolve(process.argv[flag + 1]);
  if (!process.env.LOCALAPPDATA) {
    throw new Error("LOCALAPPDATA is not set: pass --from <chrome-extension folder>");
  }
  return join(process.env.LOCALAPPDATA, "Programs", "ZCode", "resources", "chrome-extension");
}

// Each patch replaces exactly one occurrence of `find` in `file`. Lines are joined with the file's own line ending.
const PATCHES = [
  {
    label: "TAB_PLACEMENT constant",
    file: "service-worker.js",
    find: ['const GROUP_KEY_PREFIX = "zcodeGroup:";'],
    replace: [
      'const GROUP_KEY_PREFIX = "zcodeGroup:";',
      "// Local patch (not from ZCode): \"current-window\" opens the tabs ZCode creates in the user's last focused",
      '// window, inside the "ZCode" group, like Claude in Chrome does. "zcode-window" restores the stock behaviour,',
      "// which puts the group in a dedicated window.",
      'const TAB_PLACEMENT = "current-window";',
    ],
  },
  {
    label: "createTab placement",
    file: "service-worker.js",
    find: [
      "async function createTab(port) {",
      "  const windowId = await existingZCodeWindow(port);",
    ],
    replace: [
      "/** Local patch: the user's last focused normal window, so a new tab lands where the user already is. */",
      "async function currentWindowId() {",
      '  const current = await chrome.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => undefined);',
      '  return typeof current?.id === "number" ? current.id : undefined;',
      "}",
      "",
      "async function createTab(port) {",
      "  // Local patch: TAB_PLACEMENT chooses between the user's current window and the dedicated ZCode window.",
      "  const windowId =",
      '    TAB_PLACEMENT === "current-window" ? await currentWindowId() : await existingZCodeWindow(port);',
    ],
  },
];

/** Returns the patched content without touching the disk, so a failing anchor leaves the stock copy intact. */
function patchedSource(patch, sources) {
  const source = sources.get(patch.file) ?? readFileSync(join(extensionDir, patch.file), "utf8");
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const find = patch.find.join(eol);
  const occurrences = source.split(find).length - 1;
  if (occurrences !== 1) {
    throw new Error(`${patch.label}: anchor found ${occurrences} time(s) instead of 1 in ${patch.file}`);
  }
  const replacement = patch.replace.join(eol);
  sources.set(patch.file, source.replace(find, () => replacement));
}

function main() {
  const source = upstreamDir();
  const manifest = join(source, "manifest.json");
  if (!existsSync(manifest)) throw new Error(`Not a ZCode chrome-extension folder: ${source}`);
  if (basename(extensionDir) !== "extension") throw new Error(`Unexpected extension folder: ${extensionDir}`);
  rmSync(extensionDir, { recursive: true, force: true });
  cpSync(source, extensionDir, { recursive: true });
  const sources = new Map();
  for (const patch of PATCHES) patchedSource(patch, sources);
  for (const [file, content] of sources) writeFileSync(join(extensionDir, file), content);
  const { version } = JSON.parse(readFileSync(manifest, "utf8"));
  console.log(
    `ZCode Browser Bridge ${version}: copied from ${source}, ${PATCHES.length} patch(es) applied.`,
  );
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
