# ZCode Browser Bridge, patched: agent tabs in your current Chrome window

An unofficial patched copy of the **ZCode Browser Bridge** Chrome extension. ZCode's stock extension opens every tab the agent creates in a separate "ZCode" window. With this patch, those tabs open in the window you are already using, inside a "ZCode" tab group, the way Claude in Chrome does.

The browser is your own Chrome profile, so every site you are signed in to stays signed in.

Made by [sampositif](https://github.com/sampositif) for [Tayba](https://tayba.cloud).

> Not affiliated with or endorsed by Z.ai. The extension is their work under the Apache License 2.0. This repository only changes where new tabs open.

## What changes

One file, `extension/service-worker.js`: 13 lines added, 1 changed. The `tabs.create` handler opens the new tab in your last focused normal window instead of a dedicated 1280x900 window. The other 13 files of the extension are the stock ones, byte for byte.

To restore the stock behaviour, set `TAB_PLACEMENT` to `"zcode-window"` in `tools/sync-from-zcode.mjs`, run the sync, then reload the extension.

## Install

Requirements: ZCode Desktop running, Google Chrome or Microsoft Edge, and the stock ZCode Browser Bridge at version 0.1.3, the version this patch was built against.

1. Clone this repository, or download it as a ZIP.
2. In Chrome, open `chrome://extensions` and turn on **Developer mode** (top right).
3. If the stock **ZCode Browser Bridge** is already loaded, remove it. Two copies of the same extension ID cannot coexist.
4. Click **Load unpacked** (top left) and select the `extension` folder of this repository.
5. In ZCode, open **Settings → Browser Use → Default browser → Google Chrome**. The status should read **Connected**.

On Edge the steps are the same. The Developer mode switch sits at the bottom of the left sidebar.

## After a ZCode update

A ZCode Desktop update replaces the official extension folder, while Chrome keeps loading this copy. Refresh it:

```bash
node tools/sync-from-zcode.mjs   # copy the official extension from the ZCode install, then apply the patch
node tools/test-placement.mjs    # check where tabs.create opens its tab, with the stock extension as a control
```

Then click **Reload** on the extension in `chrome://extensions`.

`tools/sync-from-zcode.mjs` looks for the official extension in `%LOCALAPPDATA%\Programs\ZCode\resources\chrome-extension`, the default Windows install. On another system, pass the folder shown by **Open extension folder** in the Browser Use settings of ZCode:

```bash
node tools/sync-from-zcode.mjs --from "<folder>"
```

If ZCode changed the code around a patch anchor, the sync script stops with exit code 1 and leaves the stock copy untouched. The patch lives in the `PATCHES` table of that script.

## Limitations

Inherited from the stock extension:

- No file upload, no downloads, no browsing history, no video recording.
- `chrome://` pages, `chrome-extension://` pages and the Chrome Web Store cannot be controlled.
- The bridge speaks a private protocol to ZCode Desktop over a WebSocket on `127.0.0.1`, so a ZCode update can break it until the extension is refreshed.
- While ZCode controls a tab, Chrome shows its "started debugging this browser" bar. Click Cancel there to stop it.

## License and notices

- The ZCode Browser Bridge extension in `extension/` comes from [zai-org/ZCode](https://github.com/zai-org/ZCode), © the ZCode contributors, licensed under the Apache License 2.0. The modified lines are marked `Local patch` in `extension/service-worker.js`.
- The scripts in `tools/` are released under the same Apache License 2.0.
- [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md) are unmodified copies from the upstream repository.
