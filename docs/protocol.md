# Rogue 65 lighting protocol

Source: the JavaScript inside the official `LB_ROGUE_65_Setup_1.1.5.exe` (read, never run). Cross-checked for the read/write light commands against https://github.com/adityaanantpatil/AURAsync (a related SDCX board). **Not yet verified on this keyboard** unless marked.

## Transport
- VID `0x35AE`, PID `0x02A4`, usage page `0xFF00`, usage `0x02`.
- Report ID `0`, 64 data bytes, zero padded. Every report starts with `0x06`.
- The keyboard answers each report with one 64-byte input report starting `AA <command>`.
- Unsolicited reports starting `AA FA` announce lighting changes made on the keyboard; they are not replies.
- Send one report and wait for its reply before the next.
- No checksum.

## Commands (offsets are within the 64 data bytes)
| Purpose | Request | Reply data |
|---|---|---|
| Read lighting | `06 0A` | 11 bytes at offset 5 |
| Write lighting | `06 0B 0B 00 00` + 11 bytes | acknowledgement |
| Read a mode's saved lighting | `06 16 00 00 00 01 00 <mode>` | 11 bytes at offset 5 |
| Read per-key colours | `06 13 3A <offLo> <offHi>` | colour bytes at offset 8 |
| Write per-key colours | `06 12 <len> <offLo> <offHi> 00 00 00` + up to 56 bytes | acknowledgement |
| Write one key colour | `06 14 03 <(index*3)Lo> <Hi> 00 00 00 R G B` | acknowledgement |

Per-key data is 75 slots x RGB = 225 bytes, in chunks of 56 at offsets 0, 56, 112, 168, 224. `<len>` is `0x3B` for a full chunk and `data length + 3` for the last (`0x04`).

## Lighting bytes
| Index | Field | Range |
|---|---|---|
| 0 | type | the official app writes 1 |
| 1 | reserved | 0 |
| 2 | mode | see below |
| 3 | brightness | 0-4 |
| 4 | speed | 0-4 |
| 5 | direction | 0 or 1 (meaning depends on the effect) |
| 6 | color | 0 = effect's own colours, 1 = chosen colour; written 0 when mode is 0 |
| 7 | colorIndex | the official app writes 0 |
| 8-10 | hue, saturation, value | 0-255 each |

To restore settings exactly, write back the 11 bytes that were read.

## Modes
Letters: B brightness, S speed, D direction, C colour.

| Value | Name | Controls |
|---|---|---|
| 0 | Off | |
| 1 | Static | B C |
| 2 | Breath | B S C |
| 3 | Swing | B S C |
| 4 | Color Loop | B S |
| 5 | Stream | B S D(left/right) C |
| 6 | Bloom | B S D C |
| 7 | Vertical Wave | B S D(up/down) C |
| 8 | Cross | B S C |
| 9 | Rain | B S C |
| 10 | Meteor | B S C |
| 11 | Random | B |
| 12 | Flash Trail | B S C |
| 13 | Spectrum Wave | B S C |
| 14 | Touch Glow | B S C |
| 15 | Tide | B S C |
| 16 | Custom (per-key) | B |

## Open questions
- Does the keyboard send `AA FA` after writes from this app? If it also reads back different bytes, redo would be lost.

## Never send
`0x55` and `0x5A` (firmware update), `06 0F FF` (factory reset). Key map and macro commands are out of scope.

## Key map, macros and settings (added from the official app's code and real reads)
Verified on this keyboard: read info `06 05`, read lighting `06 0A`, read key colours `06 13 3A <offLo> <offHi>`, read key map `06 08 3A <offLo> <offHi> 00 <layer>` (**the reply's command byte is `07`**). Write lighting `06 0B` also verified.

Not yet verified on this keyboard (each is proven on one item before use):
| Purpose | Bytes after the leading `06` |
|---|---|
| Write one key | `10 07 <idx*4 lo> <hi> 00 <layer> 00 <type> <v1> <v2> <v3>` |
| Write key colours | `12 <len> <offLo> <offHi> 00 00 00 <data>` (see above) |
| Read macro area | `0C <len> <offLo> <offHi>`, data at reply offset 8, 56 bytes a chunk |
| Write macro area | `0D <len> <offLo> <offHi> <data>`, up to 59 bytes a chunk |
| Reset macro area | `0F 04` |
| Sleep timer | `FC 02 00 00 <lo> <hi>` |
| Factory reset | `0F FF` |

Key map: 75 slots per layer, 2 layers, 4 bytes per slot `[type, value1, value2, value3]`. Types: 16 mouse button or wheel, 17 cursor move, 31 keyboard function (Fn layer shortcuts), 32 standard key (value1 modifier bits ctrl 1, shift 2, alt 4, win 8; value2 HID usage), 48 media (consumer code in value1), 96 macro (value1 = macro slot). Type 19 is in the keyboard's own maps but not in the official catalog; the app treats it as protected.

Info reply (`06 05`), little-endian pairs from offset 5: version, pid, firmware, then work mode, link status, battery, charge, profile count, profile, layer count, layer, then sleep (2 bytes). Real reply: pid `0x02A4`, firmware 115, 1 profile, 2 layers, sleep raw `45` (unit unconfirmed).

## From the printed manual (`Rogue_User_Manual.pdf`)
Model AK8671, 67 keys and 1 knob. Default Fn layer: Fn+Z/X/C Bluetooth 1/2/3, Fn+V 2.4G, Fn+A Windows mode, Fn+S Mac mode, Fn+Left Win lock Win key, Fn+K next of 18 RGB effects, Fn+Tab colour, Fn+I backlight on/off, Fn+U/J speed up/down, brightness on Fn+O/L. These match key map type 31 values 8, 9, 10, 11, 14, 13, 7, 3 by position (named in `src/keymap.js`; the match is by position, not confirmed by pressing). Knob: press mute, turn for volume (the press is slot 14; rotation has no slot in the key map). **Long-pressing Fn+I resets the keyboard** (firmware side). Sleep: backlight off after 1 minute, deep sleep after 10 minutes in wireless mode (the manual gives no setting).

## Macro area (from the official app's `A`/`D` functions; real read: all `FF`, so no macros stored)
Read `06 0C <len> <offLo> <offHi>`: reply is `AA 0C ...` with data at offset 8 (verified, 74 chunks of 56, the last is 8). Write `06 0D <len> <offLo> <offHi> <data>` (up to 59 data bytes, no padding bytes; reply byte unverified). The official app writes the whole 4096 bytes.
- Bytes 0-63: 16 little-endian offsets, one per macro; `FF FF` = empty. The official writer fills this table with `FF`, then zeros everything after it.
- Events start at byte 64, packed in order, 4 bytes each: `[delay lo, delay hi, flags, code]`. The delay is in ms (the official editor limits it to 10000) and belongs to that event.
- flags: bit 7 = last event of this macro; bit 6 = key/button down (clear = up); low 6 bits = kind: 2 keyboard (code = HID usage), 3 mouse button (code 1 left, 2 right, 4 middle, 8 forward, 16 back), 4 wheel up/down (code 1 up, 255 down), 5 wheel left/right.
- Macro `n` is run by a key map entry of type 96, value1 = n, value2 = 1.
- An erased area (`FF` everywhere) decodes as 16 empty macros. Writing macros puts zeros after the table, as the official app does.

## Settings (from the official app's code)
Sleep time: `06 FC 02 00 00 <lo> <hi>`, in seconds. The official app offers 120, 300, 600, 1800, 65535 (never) or custom 60 to 65534. This keyboard reports 45 (below that range), so the app reads, restores and undoes any 16-bit value but only offers the official choices. Info reply (`06 05`) also has the length byte at offset 2 (16 on this keyboard); an extra serial number string appears at offsets 21 to 42 only when it is 40 or more. Factory reset `06 0F FF` is only sent after typing `RESET`, with a backup taken. Write replies for `FC` and `0F` are assumed to echo the command byte (unverified).

## Wireless
The 2.4G receiver is `32C2:0018` ("2.4G Wireless Receiver"). Its only vendor-defined interface is usage page `0xFFB5`, usage 1, 8-byte reports, not the 64-byte `0xFF00` settings channel, and the official app lists no such ID. Configuration therefore needs the USB cable. The keyboard keeps its settings when switched to 2.4G or Bluetooth.
