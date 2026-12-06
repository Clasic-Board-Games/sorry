/** A card in the 45-card deck. Numbers move a pawn; 'R' is the Rebound! card. There are no 6s or 9s. */
export type Card = 1 | 2 | 3 | 4 | 5 | 7 | 8 | 10 | 11 | 12 | 'R';
export type ModeId = 'modern' | 'classic' | 'partners' | 'strategy';
export type BotLevel = 0 | 1 | 2 | 3;

/**
 * Where a pawn is. -1 = in its Start circle. 0..59 = a square on the shared outer track (clockwise).
 * 100..104 = its own colour's safety lane (100 is the first square in). 200 = Home.
 */
export type Pos = number;
export const START = -1;
export const HOME = 200;
export const SAFE = 100;

/** One legal move, as offered to the player. `side` is the colour whose pawn moves (partners may move either colour). */
export interface Move {
  side: number;
  k: number;
  kind: 'exit' | 'move' | 'back' | 'rebound' | 'swap' | 'split';
  /** Every square the pawn passes through, ending where it lands (before any slide). */
  path: Pos[];
  /** Short label for the board marker, e.g. "+5", "−4", "Swap". */
  label: string;
  /** The rival pawn taken by a swap or a Rebound. */
  tgt?: [number, number];
  /** First half of a split 7: how many squares this pawn moves. */
  split?: number;
}
