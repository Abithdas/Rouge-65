// Effects and key positions for the Rogue 65, from the official app's device definition.
// c: has brightness/speed/colour; direction: labels for byte values 0 and 1.
const effect = (mode, name, flags, direction = null) => ({
  mode, name, direction,
  brightness: flags.includes('b'), speed: flags.includes('s'), color: flags.includes('c'),
});

// An effect number this app does not list (newer firmware): shown, kept as it is, no controls.
export const effectInfo = mode => EFFECTS.find(e => e.mode === mode) ?? effect(mode, `Unknown effect ${mode}`, '');

export const EFFECTS = [
  effect(0, 'Off', ''),
  effect(1, 'Static', 'bc'),
  effect(2, 'Breath', 'bsc'),
  effect(3, 'Swing', 'bsc'),
  effect(4, 'Color Loop', 'bs'),
  effect(5, 'Stream', 'bsc', ['Left', 'Right']),
  effect(6, 'Bloom', 'bsc', ['Direction 1', 'Direction 2']),
  effect(7, 'Vertical Wave', 'bsc', ['Up', 'Down']),
  effect(8, 'Cross', 'bsc'),
  effect(9, 'Rain', 'bsc'),
  effect(10, 'Meteor', 'bsc'),
  effect(11, 'Random', 'b'),
  effect(12, 'Flash Trail', 'bsc'),
  effect(13, 'Spectrum Wave', 'bsc'),
  effect(14, 'Touch Glow', 'bsc'),
  effect(15, 'Tide', 'bsc'),
  effect(16, 'Custom', 'b'),
];
export const CUSTOM = 16;

// Each row: [slot index, label, x, width], in key units.
const ROWS = [
  [[0, '`', 0], [1, '1', 1], [2, '2', 2], [3, '3', 3], [4, '4', 4], [5, '5', 5], [6, '6', 6], [7, '7', 7],
    [8, '8', 8], [9, '9', 9], [10, '0', 10], [11, '-', 11], [12, '=', 12], [13, 'Back', 13, 2], [14, 'Mute', 15]],
  [[15, 'Tab', 0, 1.5], [16, 'Q', 1.5], [17, 'W', 2.5], [18, 'E', 3.5], [19, 'R', 4.5], [20, 'T', 5.5], [21, 'Y', 6.5],
    [22, 'U', 7.5], [23, 'I', 8.5], [24, 'O', 9.5], [25, 'P', 10.5], [26, '[', 11.5], [27, ']', 12.5], [28, '\\', 13.5, 1.5], [29, 'Del', 15]],
  [[30, 'Caps', 0, 1.75], [31, 'A', 1.75], [32, 'S', 2.75], [33, 'D', 3.75], [34, 'F', 4.75], [35, 'G', 5.75], [36, 'H', 6.75],
    [37, 'J', 7.75], [38, 'K', 8.75], [39, 'L', 9.75], [40, ';', 10.75], [41, "'", 11.75], [43, 'Enter', 12.75, 2.25], [44, 'PgUp', 15]],
  [[45, 'Shift', 0, 2.25], [47, 'Z', 2.25], [48, 'X', 3.25], [49, 'C', 4.25], [50, 'V', 5.25], [51, 'B', 6.25], [52, 'N', 7.25],
    [53, 'M', 8.25], [54, ',', 9.25], [55, '.', 10.25], [56, '/', 11.25], [57, 'Shift', 12.25, 1.75], [58, '↑', 14], [59, 'PgDn', 15]],
  [[60, 'Ctrl', 0, 1.25], [61, 'Win', 1.25, 1.25], [62, 'Alt', 2.5, 1.25], [66, 'Space', 3.75, 5.75], [70, 'Alt', 9.5, 1.25],
    [71, 'Fn', 10.75, 1.25], [72, '←', 13], [73, '↓', 14], [74, '→', 15]],
];

export const KEYS = ROWS.flatMap((row, y) => row.map(([index, label, x, w = 1]) => ({ index, label, x, y, w })));
