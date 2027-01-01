# dsh-last-model-switch

English | [简体中文](README.md)

Adds a **Previous model button** to the [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) composer: one click switches back to the previously used model of the current session, another click switches back again. It toggles between the two most recent models and restores the reasoning effort each was last used with.

The button shows the name of the model it will switch to, with a return arrow on the left:

`↶ GLM-5.4` → click → `↶ GPT-6.2 Sol` → click → `↶ GLM-5.4` → …

![The previous-model button in the composer toolbar](assets/screenshot-1.png)

## How it remembers the previous model

- Tracked per session: a previous model exists only after the current session has switched models at least once.
- Updated only when the **model or provider** changes; changing only the reasoning effort is not a model switch and never replaces the previous model.
- The last **explicitly chosen** reasoning effort of each model is remembered and restored when you switch back; if a model update removed that level, the model's default effort is used instead.
- Stored in the browser's `localStorage`, so the previous model survives a page reload.
- After switching back, the previous model becomes the one you just left — repeated clicks toggle between the two.

## Usage

| Action | Result |
| --- | --- |
| One click | Switches back to the previous model and restores its last reasoning effort |
| Click again | Switches back to the model you just left (with its reasoning effort) |

The tooltip spells out the action: "Click to switch back to the previous model: … (click again to switch back)".

## Same state as the model menu

It reads and writes the same per-session model directory as the built-in model menu and submits through the same `session.selectModel` call. Therefore:

- switching here updates the model menu and the composer's model label, and vice versa;
- switching models manually in the model menu is recorded as the previous model too;
- a failed selection keeps the current model and shows the reason in the button tooltip.

## Install

Published on npm as `dsh-last-model-switch@1.0.1`. Pick one of three ways:

```powershell
# 1) Install the npm package (recommended)
plugin_manager install_bundle --target dsh-last-model-switch@1.0.1

# 2) Search for "Previous model" in the plugin market / Discover

# 3) For hacking: install the local directory (linked; edits reload live)
plugin_manager install_bundle --target D:\GithubRepository\dsh-last-model-switch
```

Or from the command line:

```powershell
dsh plugin --profile desktop add dsh-last-model-switch@1.0.1
```

Refresh the page once after installing (the browser half is plain JS, with no build step).

## When the button is hidden

This is intentional, not a fault:

- The current session has never switched models (no previous model);
- Addressed subagent sessions — such sessions may not change the model route;
- The previous model has disappeared from the catalog — the button stays visible but disabled, and the tooltip says it is unavailable;
- While a model selection is in flight the button is disabled to prevent repeated clicks.

## How it works

A browser-only bundle: no Host logic and no new session event types.

- Registers a React component as a button in the `conversation.input.left` slot (`order: 7`, right after `dsh-effort-cycle` at `order: 6`);
- Reads the current session's model directory through the built-in `@deepseek-ai/dsh-client-ui-model-selection` (`ctx.modelDirectories.directoryFor(sessionId)`), subscribes to the same store, and records the selection before every model change;
- On click it calls the same directory's `select({ provider, model, reasoningEffort? })`, i.e. `session.selectModel`;
- The previous model and each model's reasoning effort live in `localStorage` (key prefix `dsh-last-model-switch:v1:`), isolated per session.

Styling uses only DSH theme variables (`--dsw-alias-*`), so it follows light and dark themes.

## Limits

- Only appears in the Web GUI composer toolbar; not in terminals or headless runs.
- Depends on the built-in `dsh-client-ui-model-selection`; in profiles without that package the button is not registered (nothing crashes).
- Remembers only the two most recent models (toggles A ↔ B); no deeper history stack.
- Makes no network requests, reads no files, collects no data.

## Compatibility

`engines.dsh` is declared as `>=0.2.2-rc.5 <0.5.0` (covers DSH 0.4.x; under 0.4.1-alpha.1 the `conversation.input.left` slot, `modelDirectories`, and `session.selectModel` were checked to still exist).

### Verification status (stated honestly)

- ✅ Syntax: `client.js` / `index.js` pass `node --check`; `package.json` and both locale files are valid JSON.
- ✅ Consistent identifiers: package name, `cordis.patch.yml` id, `client.js` module id and slot id all match.
- ✅ Unit tests: `node --test test/plugin.test.mjs` passes all 4 tests (toggle with effort restore, effort-only change keeps history, persistence across reload, subagent hidden, unavailable target disabled, failure message).
- ✅ Installation: installed in the local `desktop` profile via `plugin_manager install_bundle` (`application: applied`, `enabled: true`, v1.0.0).
- ✅ Live UI verification (2026-12-29, DSH 0.2.3-alpha.2 / desktop profile): in a new blank session whose default model was deepseek-v4-1-flash · routing group (Off), switching to GLM-5.4 · 智谱GLM-国际 through the model menu made the button "Previous model: deepseek-v4-1-flash · routing group" appear in the composer toolbar; clicking it switched back to deepseek-v4-1-flash · routing group with its Off effort restored, and the button then pointed at GLM-5.4 · 智谱GLM-国际.

## License

[MIT](LICENSE)
