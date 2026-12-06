# Rogue 65 Full Features Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add backup/restore, key remapping, macros and settings to the existing lighting app, with undo and read-back verification.

**Architecture:** New pure modules (`keymap`, `macros`, `settings`, `backup`) encode and decode bytes; `protocol` composes them into one full state `{effect, keys, keymap, macros, sleep}`; the existing controller writes only what changed and moves history only after a verified write. Each new write type is proven on one item on the real keyboard (a gate task) before bulk writes or UI are built on it.

**Tech Stack:** Plain ES modules, WebHID, `node --test`, no runtime dependencies (unchanged). The Tauri window is a separate plan.

**Spec:** `docs/superpowers/specs/2026-12-06-rogue65-full-features-design.md` (extends `2026-11-30-rogue65-rgb-design.md`). Official app source for ground truth: `vendor/src/build/_next/static/chunks/app/page-*.js` (read only, never run).

## Global Constraints

- Device `35AE:02A4`, usage page `0xFF00`, usage `2`, report ID 0, 64 data bytes, one request in flight, reply matched by command byte.
- Key map reads are requested with command `0x08` and answered with command byte `0x07`.
- Key map entry is `[type, value1, value2, value3]`; 75 slots per layer; 2 layers. Types: 16 mouse button/wheel, 17 cursor move, 31 keyboard function, 32 standard key (value1 modifier bits, value2 HID usage), 48 media (consumer code in value1), 96 macro (value1 = slot). Type 19 appears in the keyboard's own maps and is not in the official catalog: treat it as protected.
- Commands used (bytes after the leading `06`): read info `05`; read lighting `0A`; read key colours `13 3A <offLo> <offHi>`; read key map `08 3A <offLo> <offHi> 00 <layer>`; write one key `10 07 <idx*4 lo> <hi> 00 <layer> 00 <type> <v1> <v2> <v3>`; read macro area `0C <len> <offLo> <offHi>` (56-byte chunks, data at reply offset 8); write macro area `0D <len> <offLo> <offHi> <data>` (up to 59 bytes); macro reset `0F 04`; sleep timer `FC 02 00 00 <lo> <hi>`; factory reset `0F FF`.
- Never send firmware-update commands (`0x55`, `0x5A`). Any write command not yet seen working on this keyboard is first proven on one item (gate tasks).
- Backup is required before the first change of a session. Factory reset requires typing `RESET`.
- Downloads and installs need the user's permission. The user runs hardware checks.

## Review Focus

- Official app still open, so two reads of the full state disagree: backup is refused with "Close the official Lethal Black app, then reconnect" (Task 4).
- A key write the keyboard accepts but that reads back different: shows the difference, history unchanged, key shown as it really is (Task 3).
- A backup file from another model, firmware or with wrong slot counts: rejected, nothing written (Task 4).
- Remapping removes the only way to reach the Fn layer or all standard keys on layer 0: needs confirmation (Task 6).
- Macro area that does not round-trip (decode then encode differs): macro writes disabled with a message (Task 7).
- Factory reset without the typed word `RESET`: nothing is sent (Task 10).

## File structure

`src/keymap.js` key map bytes. `src/macros.js` macro area bytes. `src/settings.js` info, sleep, resets. `src/backup.js` backup file. `src/protocol.js` (modify) full state. `src/app.js` (modify) controller. `src/device.js` (modify) reply matching. `src/ui.js` (modify) shell and tabs; `src/ui-remap.js`, `src/ui-macros.js`, `src/ui-settings.js` new tab screens. `vendor/keycodes.json` is the source for `src/catalog.js` (generated once).

---

### Task 1: Protocol notes and real fixtures

**Files:** Modify `docs/protocol.md`; Create `tests/fixtures/real-readall.json`, `src/catalog.js`.

**Interfaces:** Produces `CATALOG: {id, label, keycodes: {name, type, value1, value2, value3}[]}[]` (6 groups from `vendor/keycodes.json`, English names only) and `real-readall.json` with `{keyColours: string[5], layer0: string[6], layer1: string[6]}` (comma-separated raw reply bytes, from the real keyboard).

- [ ] **Step 1:** Add the commands in Global Constraints to `docs/protocol.md` with their status (verified on hardware: info, lighting, key colours, key map read; unverified: all other writes) and the key types.
- [ ] **Step 2:** Copy `scratchpad\readall.json` into `tests/fixtures/real-readall.json`.
- [ ] **Step 3:** Generate `src/catalog.js` from `vendor/keycodes.json` as `export const CATALOG = [...]`; drop the non-English entry (`灯光方向`) or rename it `Light Direction`.
- [ ] **Step 4:** Test `tests/catalog.test.js`: six groups; ids 50-55; every keycode has numeric type and three values; `Esc` is `{type: 32, value1: 0, value2: 41, value3: 0}`; `Mute` is `{type: 48, value1: 226}`. Run `npm test` (expect green).
- [ ] **Step 5:** Commit `docs: key map protocol and real fixtures`.

### Task 2: Key map module

**Files:** Create `src/keymap.js`; Test `tests/keymap.test.js`.

**Interfaces:** Consumes `CATALOG`, `real-readall.json`. Produces:
`KEY_SLOTS = 75`; `LAYERS = 2`;
`keymapReadRequests(layer: 0|1): Uint8Array[]` (6 reports at offsets 0, 56, 112, 168, 224, 280);
`decodeKeymap(replies: Uint8Array[]): Entry[]` (75 `{type, value1, value2, value3}`; data at reply offset 8);
`encodeKeyWrite(layer, slot, entry): Uint8Array`;
`validateEntry(entry): void` (throws `RangeError`; bytes 0-255, type in {16, 17, 31, 32, 48, 96});
`isProtected(entry): boolean` (type not in the catalog types, e.g. 19);
`describeEntry(entry): string` (catalog name, else `Type <t> <v1> <v2> <v3>`).

- [ ] **Step 1: Write failing tests:** decoding the real fixture layer 0 gives slot 0 `{32, 0, 41, 0}` (Esc), slot 14 `{48, 226, 0, 0}` (Mute); layer 1 slot 0 `{32, 0, 53, 0}`; `keymapReadRequests(1)[0]` data starts `[6, 8, 0x3A, 0, 0, 0, 1]`; `encodeKeyWrite(1, 14, {type: 48, value1: 205, value2: 0, value3: 0})` starts `[6, 0x10, 7, 56, 0, 0, 1, 0, 48, 205, 0, 0]`; slot 75 and layer 2 throw `RangeError`; `isProtected({type: 19})` true and Esc false; `describeEntry` of Mute is `Mute`.
- [ ] **Step 2:** `npm test`, expect FAIL (module missing).
- [ ] **Step 3:** Implement the signatures above.
- [ ] **Step 4:** `npm test`, expect PASS.
- [ ] **Step 5:** Commit `feat: add key map module`.

### Task 3: Full state, controller and reply matching

**Files:** Modify `src/protocol.js`, `src/app.js`, `src/device.js`; Test `tests/protocol.test.js`, `tests/app.test.js`, `tests/device.test.js`.

**Interfaces:** Consumes Task 2. Produces:
- State shape `{effect, keys, keymap: Entry[][2], macros: number[] | null, sleep: number | null}`; `normalise` fills missing parts from the base; `macros` and `sleep` stay `null` until their tasks read them.
- `readRequests({keymap = true} = {}): Uint8Array[]` and `decode(replies, {keymap = true})` read lighting, key colours and both key maps.
- `replyCommand(request: Uint8Array): number` returns 7 for request command 8, otherwise the request's own command.
- `encode(next, previous): Uint8Array[]` additionally emits one `encodeKeyWrite` per changed entry.
- `device.send(reports, {timeoutMs, replyFor = r => r[1]})`; the controller passes `replyCommand`.
- Controller: `apply` etc. unchanged, plus `verify` after any key-map write: re-read the written slot's chunk and compare; on mismatch throw `Error('The keyboard saved something different for <describeEntry> on layer <n>')` and set history to what the keyboard really holds (one refresh), not the requested state.

- [ ] **Step 1: Write failing tests:** `replyCommand` of a request with command 8 is 7; `decode(readReplies)` of the real fixture plus fake light/colour replies yields `keymap[0][0]` Esc; `encode` of a state with one changed entry emits exactly one report equal to `encodeKeyWrite`; the device test: a request with command 8 resolves with a reply whose command byte is 7 when `replyFor` is passed, and times out without it; controller test: with a fake device that stores a different entry than written, `apply` rejects with the message above and `history.current.keymap` equals the stored entry; a failed key write leaves history unchanged and the next apply rewrites every key-map entry (extends the existing `unsure` rule); state without `keymap` in an old profile is filled from the current state.
- [ ] **Step 2:** `npm test`, expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test`, expect all green; the existing 36 tests still pass.
- [ ] **Step 5:** Commit `feat: full state with key map and verified writes`.

### Task 4: Backup and restore (logic)

**Files:** Create `src/backup.js`; Modify `src/app.js` (backup gate); Test `tests/backup.test.js`, `tests/app.test.js`.

**Interfaces:** Consumes Task 3. Produces:
`createBackup(state, info): object` where `info = {firmware, pid}` and the object is `{app: 'rogue65-backup', version: 1, createdAt, firmware, pid, state}`;
`parseBackup(json: string): {state, firmware, pid, createdAt}` (throws on non-JSON, wrong `app`, `pid !== 0x02A4`, `keymap` not 2×75, bad bytes; never partial);
`readFullState(device, {macros = false} = {}): Promise<State>` reads twice and requires equality (else `Error` containing `Close the official Lethal Black app`);
controller `requireBackup(): void`: `apply`, `undo`, `redo` and `restoreOriginal` reject with `Take a backup first` until `controller.markBackedUp()` has been called; `restoreBackup(backup): Promise<void>` is one undoable step.

- [ ] **Step 1: Write failing tests:** round trip `parseBackup(JSON.stringify(createBackup(s, i)))`; each of: non-JSON, `{"app":"x"}`, `pid` 1, keymap with 74 entries, entry byte 300 → throws and returns nothing; `readFullState` with a fake device whose second read differs rejects with the close-the-official-app message; controller rejects `apply` before `markBackedUp()` and accepts after; `restoreBackup` then `undo` returns to the earlier state; a backup whose firmware differs from the connected one is accepted but flagged by returning `{warning: string}` from `parseBackup` callers (test that `restoreBackup` resolves with `{warning}` containing both versions).
- [ ] **Step 2:** `npm test`, expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test`, expect PASS.
- [ ] **Step 5:** Commit `feat: backup, restore and first-change gate`.

### Task 5: Hardware gate A, one key write (the user runs this)

**Files:** Create `spike/keymap.html`.

- [ ] **Step 1:** Page with Connect, "Read slot", "Write test", "Restore". Connect reads layer 1 and saves the original entry of layer 1 slot 14 (Mute position); "Write test" writes `{48, 205, 0, 0}` (Play/Pause) to layer 1 slot 14 with `encodeKeyWrite`, logging every report received; "Restore" writes the saved entry back; each write is followed by a read of that chunk and the page prints whether it matches. The page also has "Colour test" and "Colour restore": they write slot 0's key colour (`06 12 04 00 00 00 00 00 R G B` for chunk offset 0 is not used; use the existing `encode` key-colour reports with only slot 0 changed) and read it back, because key-colour writes have not been proven on this keyboard either.
- [ ] **Step 2:** Serve with `npm start`; the user opens `http://localhost:8000/spike/keymap.html` in Chrome with the official app closed and reports the log.
- [ ] **Step 3:** Record in `docs/protocol.md`: the reply command byte for write `0x10`, and whether read-back matched. **If the write is not accepted or reads back wrong, stop and report; do not start Task 6.**
- [ ] **Step 4:** If the reply byte is not equal to the request command, update `replyCommand` and its test in Task 3's files.
- [ ] **Step 5:** Commit `spike: prove key write`.

### Task 6: Backup and remap screens

**Files:** Create `src/ui-remap.js`; Modify `index.html`, `src/ui.js`, `src/style.css`; Test `tests/ui-remap.test.js` (pure helpers only).

**Interfaces:** Consumes Tasks 2-4. Produces tabs (Lighting, Keys, Macros, Settings), a Backup bar (Take backup, Export, Import, Restore), and `src/ui-remap.js` exports `planRemap(state, layer, slot, entry): {warnings: string[]}` (pure).

- [ ] **Step 1: Write failing tests** for `planRemap`: changing a protected entry returns a warning naming the slot; a change leaving layer 0 with no type-32 entry returns a warning; a normal remap returns none.
- [ ] **Step 2:** `npm test`, expect FAIL.
- [ ] **Step 3:** Implement `planRemap`; build the Keys tab: layer switch, key grid showing `describeEntry` per slot, click opens a searchable picker over `CATALOG` groups (never offers type 19), reset-slot-to-backup, warnings shown in a confirm dialog before writing; all writes through `controller.apply`.
- [ ] **Step 4:** Take backup performs `readFullState` and `markBackedUp()`, saves to `localStorage` under `rogue65.backup`, and Export downloads JSON; Import validates with `parseBackup` and shows its warning before `restoreBackup`.
- [ ] **Step 5:** Verify in the browser pane against a fake HID (as in the first plan): remap a key, undo, redo, import a bad file shows an error and changes nothing; then the user checks one remap and one undo on the real keyboard.
- [ ] **Step 6:** Commit `feat: backup bar and key remapping`.

### Task 7: Macro module

**Files:** Create `src/macros.js`; Test `tests/macros.test.js`; Modify `docs/protocol.md`; Create `tests/fixtures/real-macros.json`.

**Interfaces:** Produces `MACRO_BYTES = 4096`; `macroReadRequests(): Uint8Array[]` (74 chunks of 56); `macroWrites(bytes, previous): Uint8Array[]` (chunks of 59, only changed chunks); `decodeMacros(bytes: number[]): Macro[]` (16 macros) and `encodeMacros(macros): number[]` with `Macro = {events: MacroEvent[]}`; the exact `MacroEvent` fields are set in Step 1.

- [ ] **Step 1:** Read the official app's macro list parser and serializer (functions near the `setMacroData`, `getMacroData` and the macro editor in `page-*.js`), write the byte layout and event meanings into `docs/protocol.md`, and fix the `MacroEvent` type from it.
- [ ] **Step 2:** With the keyboard connected (read-only), read the macro area into `tests/fixtures/real-macros.json` as 4096 numbers (use the `0C` read from Global Constraints).
- [ ] **Step 3: Write failing tests:** `encodeMacros(decodeMacros(real)) ` equals the real bytes exactly; `decodeMacros` of 4096 zeros yields 16 empty macros; `macroWrites(a, a)` is empty; changing one byte yields exactly one chunk write with the right offset; an event list too large for 4096 bytes throws `RangeError('Macros are too big for the keyboard')`.
- [ ] **Step 4:** `npm test`, expect FAIL; implement; `npm test`, expect PASS. **If the round-trip test cannot pass, stop: macro writes stay disabled and the user decides.**
- [ ] **Step 5:** Commit `feat: macro module`.

### Task 8: Hardware gate B, one macro write (the user runs this)

**Files:** Create `spike/macro.html`.

- [ ] **Step 1:** Page that reads the macro area, writes it back unchanged with `macroWrites`, reads again and compares; then writes a one-event test macro into the last free slot, reads back, and "Restore" writes the original area back. Logs every reply.
- [ ] **Step 2:** The user runs it with the official app closed, after a backup (Task 6) is exported.
- [ ] **Step 3:** Record reply bytes and result in `docs/protocol.md`. **Stop if any read-back differs.**
- [ ] **Step 4:** Commit `spike: prove macro write`.

### Task 9: Macro screen

**Files:** Create `src/ui-macros.js`; Modify `src/ui.js`, `src/app.js`, `src/protocol.js`; Test `tests/ui-macros.test.js` (recorder logic).

**Interfaces:** Produces `eventsFromInput(log: {type, code, down, time}[]): MacroEvent[]` (pure; converts a recorded key and mouse log into events with delays) and the Macros tab; macros join the full state (`state.macros`), written through `macroWrites`.

- [ ] **Step 1: Write failing tests** for `eventsFromInput`: down/up pairs keep order, delays equal timestamp differences, a delay over the format's maximum is clamped (value from Task 7), mouse wheel is recorded.
- [ ] **Step 2:** `npm test`, expect FAIL; implement; `npm test`, expect PASS.
- [ ] **Step 3:** Macros tab: 16 slots, record, edit event list (delete, change delay, reorder), clear slot, bind a slot to a key through the Keys tab picker's Macro group (type 96); disabled with the Task 7 message if the round trip failed on this keyboard.
- [ ] **Step 4:** Check against the fake HID; the user records, saves and runs one macro on the real keyboard and undoes it.
- [ ] **Step 5:** Commit `feat: macro screen`.

### Task 10: Settings

**Files:** Create `src/settings.js`, `src/ui-settings.js`; Modify `src/ui.js`; Test `tests/settings.test.js`.

**Interfaces:** Produces `infoRequest(): Uint8Array`; `decodeInfo(reply: Uint8Array): {version, pid, firmware, workMode, linkStatus, battery, charge, profileCount, profile, layerCount, layer, sleep}` (little-endian pairs; from the real reply `AA 05 10 00 00 01 00 A4 02 73 00 01 01 00 03 01 00 02 00 2D`: `pid 0x02A4`, `firmware 115`, `profileCount 1`, `layerCount 2`, `sleep 45`); `sleepWrite(value): Uint8Array` (`[6, 0xFC, 2, 0, 0, lo, hi]`); `macroResetRequest()`; `factoryResetRequest()`; `confirmReset(text): boolean` (true only for exactly `RESET`).

- [ ] **Step 1: Write failing tests** with the real reply bytes above and: `sleepWrite(300)` is `[6, 0xFC, 2, 0, 0, 44, 1]`; `confirmReset('reset')` false, `confirmReset('RESET')` true; the factory-reset action in a fake controller sends nothing unless `confirmReset` passed, then re-reads the full state.
- [ ] **Step 2:** `npm test`, expect FAIL; implement; `npm test`, expect PASS.
- [ ] **Step 3:** Settings tab: device info panel; sleep timer showing the raw value with the unit marked unconfirmed, and write disabled until the user runs the check in Step 4; macro reset and factory reset buttons with the typed confirmation; both require a backup first.
- [ ] **Step 4 (user):** change the sleep timer to one other value on the real keyboard, confirm by waiting or by the official app's display what unit it uses; record in `docs/protocol.md` and enable writing with the right unit label.
- [ ] **Step 5:** Commit `feat: settings screen`.

### Task 11: Review fixes

**Files:** Modify `src/device.js`, `src/ui.js`, `src/history.js`, `src/protocol.js`; Test the matching test files.

- [ ] **Step 1: Write failing tests:** `close()` rejects a pending write with `The keyboard was disconnected`; cancelling the picker keeps the existing connection open (`connect` resolves first, old device closed after); a background refresh does not hide an existing error banner (pure helper `shouldHideBanner(source)` in `ui.js`); `decode` accepts mode, brightness and speed bytes outside 0-16/0-4 and `normalise` keeps them for restore; a profile name that exists is confirmed before being replaced by import (existing behaviour kept, test names it).
- [ ] **Step 2:** `npm test`, expect FAIL; implement; `npm test`, expect PASS.
- [ ] **Step 3:** Commit `fix: reconnect, picker, banner and strictness issues`.

### Task 12: Final check

- [ ] **Step 1:** `npm test` all green; update `README.md` with the new features and the backup rule; list in it what was checked on the keyboard (from the gate tasks and user checks).
- [ ] **Step 2:** The user does one end-to-end check on the real keyboard: backup, remap, macro, undo, restore backup, replug.
- [ ] **Step 3:** Commit `docs: update README`.
