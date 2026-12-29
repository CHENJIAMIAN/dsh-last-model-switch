# Previous model

A **button** in the composer toolbar: click it to switch back to the **previously used model** of the current session; click again to switch back. It toggles only between the two most recent models and never walks further back.

The button shows the name of the model it will switch to, with a return arrow on the left; the tooltip spells out the full action.

## Usage

| Action | Result |
| --- | --- |
| One click | Switches back to the previous model and restores the reasoning effort it was last used with |
| Click again | Switches back to the model you just left (with its reasoning effort) |

## How it remembers the previous model

- Tracked per session: there is a previous model only after the current session has switched models at least once.
- Updated only when the **model or provider** changes; changing only the reasoning effort is not a model switch and never replaces the previous model.
- The last **explicitly chosen** reasoning effort of each model is remembered and restored when you switch back; if a model update removed that level, the model's default effort is used instead.
- Stored in the browser's `localStorage`, so the previous model survives a page reload.
- After switching back, the previous model becomes the one you just left — so repeated clicks toggle between the two.

## Same state as the model menu

It reads and writes the same per-session model directory as the built-in model menu and submits through the same `session.selectModel` call. Therefore:

- switching here updates the model menu and the composer's model label, and vice versa;
- switching models manually in the model menu is recorded as the previous model too;
- a failed selection keeps the current model and shows the reason in the button tooltip.

## When the button is hidden or disabled

- The current session has never switched models (no previous model) — the button is not shown.
- Addressed subagent sessions — the button is not shown (such sessions may not change the model route).
- The previous model has disappeared from the catalog (deleted, provider offline) — the button stays visible but disabled, and the tooltip says it is currently unavailable.
- While a model selection is in flight (`selecting`) the button is disabled to prevent repeated clicks.

## Limits

- Only appears in the Web GUI composer toolbar.
- Depends on the built-in `@deepseek-ai/dsh-client-ui-model-selection`; in profiles without that package the button is not registered (nothing crashes).
- Remembers only the two most recent models (toggles A ↔ B); no deeper history stack.
- Makes no network requests, reads no files, collects no data.

## License

MIT
