import { HOME, SAFE, START, type Pos } from './types.js';

/**
 * The board: a square ring of 60 track squares, 15 per side, numbered clockwise from the top-left corner.
 * Side 0 is the top (Red), 1 the right (Blue), 2 the bottom (Yellow), 3 the left (Green).
 * On each side: a 4-square slide starts on square 1, the safety lane branches off square 2, Start lets out on
 * square 4 (the end of that slide), and a 5-square slide starts on square 9.
 */
export const TRACK = 60;
export const SIDE_NAMES = ['Red', 'Blue', 'Yellow', 'Green'] as const;
export const exitSquare = (side: number) => side * 15 + 4;
export const entrySquare = (side: number) => side * 15 + 2;

export interface Slide { side: number; from: number; to: number }
export const SLIDES: Slide[] = [0, 1, 2, 3].flatMap(s => [{ side: s, from: s * 15 + 1, to: s * 15 + 4 }, { side: s, from: s * 15 + 9, to: s * 15 + 13 }]);
export const SLIDE_AT: Record<number, Slide> = Object.fromEntries(SLIDES.map(s => [s.from, s]));

/** One step forward for a pawn of `side`. Null if it can't (in Start, or past Home). */
export function stepFwd(side: number, p: Pos): Pos | null {
  if (p === START || p === HOME) return null;
  if (p >= SAFE) return p === SAFE + 4 ? HOME : p + 1;
  return p === entrySquare(side) ? SAFE : (p + 1) % TRACK;
}
/** One step back. A pawn never backs into its safety lane, but can back out of it. */
export function stepBack(side: number, p: Pos): Pos | null {
  if (p === START || p === HOME) return null;
  if (p === SAFE) return entrySquare(side);
  if (p > SAFE) return p - 1;
  return (p + TRACK - 1) % TRACK;
}

/**
 * The squares a pawn passes through moving n squares. Null if the move is impossible (exact count to Home), unless
 * `loose` (house rule) lets an overshoot stop at Home.
 */
export function walk(side: number, p: Pos, n: number, dir: 1 | -1, loose = false): Pos[] | null {
  const out: Pos[] = [];
  let x: Pos | null = p;
  for (let i = 0; i < n; i++) {
    const nx: Pos | null = dir > 0 ? stepFwd(side, x!) : stepBack(side, x!);
    if (nx === null) { if (loose && dir > 0 && x === HOME && out.length) return out; return null; }
    x = nx;
    out.push(x);
  }
  return out;
}

/** Squares left to reach Home (Start counts as 66: one more than a full lap from the exit square). */
export function remaining(side: number, p: Pos): number {
  if (p === START) return 66;
  if (p === HOME) return 0;
  if (p >= SAFE) return 5 - (p - SAFE);
  return ((entrySquare(side) - p + TRACK) % TRACK) + 6;
}

/** Grid cell (0..15) of a track square, for drawing. */
export function cellOf(t: number): [number, number] {
  return t < 15 ? [t, 0] : t < 30 ? [15, t - 15] : t < 45 ? [15 - (t - 30), 15] : [0, 15 - (t - 45)];
}
/** Rotate a point on the 16x16 board a quarter turn clockwise, `s` times (side 0 coordinates to side s). */
export function rotate(s: number, x: number, y: number): [number, number] {
  for (let i = 0; i < s; i++) { const nx = 16 - y; y = x; x = nx; }
  return [x, y];
}
const OFF = [[-0.5, -0.45], [0.5, -0.45], [-0.5, 0.5], [0.5, 0.5]];
/** Centre of where a pawn stands, in board units (0..16). */
export function pawnXY(side: number, k: number, p: Pos): [number, number] {
  if (p === START) { const [x, y] = rotate(side, 4.9, 2.5); return [x + OFF[k][0], y + OFF[k][1]]; }
  if (p === HOME) { const [x, y] = rotate(side, 2.5, 7.4); return [x + OFF[k][0] * 0.9, y + OFF[k][1] * 0.9]; }
  if (p >= SAFE) return rotate(side, 2.5, 1.5 + (p - SAFE));
  const [x, y] = cellOf(p);
  return [x + 0.5, y + 0.5];
}
