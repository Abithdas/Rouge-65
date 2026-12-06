// Ready-made macros. Each one only presses keys Windows already understands.
const tap = (code, hold = 20, wait = 20) => [
  { type: 2, code, down: true, delay: hold },
  { type: 2, code, down: false, delay: wait },
];
const WIN = 227, D = 7, X = 27, U = 24, H = 11;
const winDown = (wait = 20) => ({ type: 2, code: WIN, down: true, delay: wait });
const winUp = (wait = 20) => ({ type: 2, code: WIN, down: false, delay: wait });

export const PRESETS = [
  {
    name: 'Show desktop (Win+D)',
    note: 'Minimises everything. Press again to bring the windows back.',
    events: [winDown(), ...tap(D), winUp(0)],
  },
  {
    name: 'Hibernate (Win+X, U, H)',
    note: 'Opens the Windows power menu and picks Hibernate. Hibernate must be on in Windows (run "powercfg /hibernate on" once as administrator).',
    events: [winDown(), ...tap(X), winUp(400), ...tap(U, 30, 300), ...tap(H, 30, 0)],
  },
];
