# Rogue 65 full-feature app: design

Status: awaiting approval. Extends `2026-11-30-rogue65-rgb-design.md`, which is built.

## Intent
The user wants the app to match the official Lethal Black app, with a better UI and with undo and restore on every change. The official app is hard to use, has few controls, and cannot revert a change without a factory reset.

## Goals
1. Everything below works on the user's Rogue 65 (firmware 115), through the same USB commands as the official app.
2. A full backup that can be exported, imported and restored, taken automatically before the first change of a session.
3. Undo and redo cover key maps, macros and settings as well as lighting.
4. Never leave the keyboard unusable.

## Scope
| Feature | Notes |
|---|---|
| Lighting, per-key colours, profiles | Built |
| Backup and restore | New, built first |
| Key remapping on both layers | Catalog of 6 groups (Basic 123, Media 20, Mouse 8, Shortcut 5, Custom 10, Macro 16) |
| Macros | 16 slots in a 4096-byte area; record, edit delays, bind to a key |
| Settings | Device info, sleep timer, macro area reset, factory reset (typed confirmation) |
| Tauri window | Last; its own plan |

## Non-goals
Firmware update or bootloader commands (never sent), the knob's rotation (no slot found in the layout; revisit if evidence appears), onboard profile switching (the board reports 1 profile), per-app lighting, reactive effects, custom firmware.

## Anti-goals
- A write the keyboard accepted but that changed something else.
- A remap that removes every way to reach the Fn layer or restore, without a warning.
- Sending any command not recorded in `docs/protocol.md`.

## Constraints
- Device `35AE:02A4`, settings interface usage page `0xFF00`, report ID 0, 64 data bytes. Chrome or Edge, USB cable, official app closed.
- One in-flight request at a time; a timeout ends the connection (existing behaviour).
- Verified on this keyboard: reading info (`06 05`), lighting (`06 0A`), key colours (`06 13`), key map (`06 08`, **reply command byte is `07`**); writing lighting. **Unverified: writing key colours, key maps, macros, settings.**
- Key map entry is 4 bytes `[type, value1, value2, value3]`, 75 slots per layer, 2 layers. Types: 16 mouse button/wheel, 17 cursor move, 31 keyboard function, 32 standard key (value1 modifier bits, value2 HID usage), 48 media (consumer code in value1), 96 macro (value1 = macro slot).
- Known commands from the official app: write one key `06 10 07 <idx*4 lo,hi> 00 <layer> 00 <4 bytes>`; bulk key map `06 09 3B …`; macro area read `06 0C <len> <off lo,hi>` and write `06 0D <len> <off lo,hi> …`; macro reset `06 0F 04`; sleep timer `06 FC 02 00 00 <lo> <hi>`; factory reset `06 0F FF`. Exact bytes are recorded and checked in the builder's first task for each feature.

## Approaches
| Option | Trade-off |
|---|---|
| A. Extend the current modules with `keymap`, `macros`, `backup`, `settings` (chosen) | Reuses the tested device, history and controller; one codebase for the browser and Tauri |
| B. Rewrite as a new app | Loses working, tested code |
| C. Rust first | Slower to prove commands; the protocol is easier to explore in the browser |

The user approved the scope and ordering (backup, remap, macros, rest) and Tauri last.

## Safety rules (apply to every feature)
- **Backup first:** the first change in a session is blocked until a full backup (lighting, 225 key-colour bytes, both key maps, macro area, sleep value) has been read twice with matching results and stored in browser storage; the user can also export it.
- **Prove writes on one item first:** each new write type is first tried on a single value (one key, one macro slot) and read back and compared before bulk writes are enabled. A mismatch stops and shows the difference.
- **Read-back verification** after every key-map and macro write.
- **Round trip before write:** for macros, decode the existing area and re-encode it; it must equal the original bytes before any macro write is allowed.
- **Fn guard:** changing or removing the Fn key on either layer, or a change that leaves layer 0 without any standard key, requires confirmation.
- **Factory reset** needs typing `RESET`, and the app re-reads everything afterwards.
- **Flash wear:** drags and slider moves are one write; undo steps write only changed keys.

## Undo model
State is extended to `{effect, keys, keymap: [layer0, layer1], macros, sleep}`. `encode(next, previous)` writes only what changed. A restore from backup is one undoable step.

## Order of work
1. Protocol notes and backup/restore (read-only first, then restore proven on one value).
2. Key remapping: key picker, two layers, reset-to-backup, Fn guard.
3. Macros: decode and round-trip, record, edit, delay, bind.
4. Settings: device info, sleep timer (the keyboard reports `45`; units unconfirmed, so show raw and write only after a verified test), resets.
5. Review fixes (reconnect race, cancelled picker, banner, damaged-value handling).
6. Tauri window (separate design and plan).

## Left to the builder
Screen layout and wording, backup file format, how the key picker is grouped and searched, the macro editor layout, names for the type-31 keyboard functions after testing each against the keyboard.
