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
