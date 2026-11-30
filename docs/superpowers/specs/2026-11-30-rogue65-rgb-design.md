# Rogue 65 RGB web app: design

Status: awaiting approval

## Intent
A browser app to control the lighting on a Lethal Black Rogue 65, replacing the official app for that job. The official app's UI is poor, it offers few controls, and a changed setting cannot be reverted without resetting the keyboard and redoing everything.

## Goals
1. A clearer UI for lighting.
2. Every lighting control we can show the firmware supports.
3. Any change made in the app can be undone and redone, with no keyboard reset.
4. Named lighting profiles that can be saved and re-applied.

## Non-goals (my call)
Key remapping, macros, knob actions, firmware updates, Bluetooth or 2.4 GHz configuration, running in the background.

## Anti-goals
- Undo that silently restores something different from what was there.
- Sending guessed commands to the keyboard.
- Any firmware flashing.

## Constraints
- Device seen on this PC: product `Rogue65`, USB VID `0x35AE`, PID `0x02A4`.
- Likely settings channel: interface MI_02, usage page `0xFF00`, usage `0x02`, 65-byte input and output reports as Windows counts them (including the report ID byte). That it carries settings is not yet verified.
- No public protocol documentation found. sharkfin lists a "Rogue65" with a different USB ID (`3151:5056`), so do not assume its commands apply.
- WebHID: Chrome or Edge on desktop, served from localhost or HTTPS. USB cable only.
- Official software: https://lethalblack.com/pages/downloads (`LB_ROGUE_65_Setup_1.1.5.exe`, Windows). Close it while the new app is connected.

## Approaches
| Option | Gain | Cost |
|---|---|---|
| A. Browser app (chosen) | New UI, undo, profiles, nothing to install | Needs the protocol |
| B. Windows desktop app | A plus tray and automation | More to build and maintain |
| C. Backup tool for the official app | Quick if possible | Same UI and controls; feasibility unchecked |

The user chose A ("browser app is fine for me if it works"). It covers both complaints with the least to build and can be wrapped as a desktop app later.

## Phase 1: find out if it works
Nothing else is built until this passes.
1. Learn the commands. First look for readable sources (the official installer's contents, the vendor web hub's scripts). Otherwise the user installs USBPcap and Wireshark and records the official app while changing one lighting setting at a time. Downloads and installs need the user's permission.
2. Write the findings to `docs/protocol.md`: each command, its bytes, the reply, whether it saves to flash, and whether current settings can be read back.
3. Prove it with a minimal page: connect, send one captured lighting change, change it back.

Pass: both changes visibly happen and the keyboard still types normally. Fail: stop and report; the user decides what next.

## Phase 2: the app
- Plain HTML, CSS and JavaScript modules with no runtime dependencies, served locally (my call).
- `protocol`: turns lighting settings into report bytes and back. No UI, unit tested against captured bytes.
- `device`: WebHID connect, disconnect, send, wait for reply with timeout.
- `history`: undo/redo stacks of full lighting states, plus profiles, kept in browser storage with file export and import.
- `ui`: connect screen, keyboard preview, controls for whatever Phase 1 confirms (expected: effect, colour, brightness, speed, per-key colour), undo, redo, profiles.

## Undo behaviour
- If settings can be read back: read and keep an "original" snapshot on connect; offer "Restore original".
- If not: say so in the app. Undo covers only changes made in this app, starting from the first full state the user applies.
- A slider drag counts as one step and writes on release, to limit flash wear.
- History only advances after the keyboard accepts a write. On failure, keep the previous state and show the error.

## Testing
Unit tests for `protocol` and `history`; manual checks on the real keyboard for each control and for undo after replugging.

## Left to the builder
Visual style, file layout, profile file format.
