import { TRACK, remaining } from './board.js';
import { anyPlayable, applyMove, legalMoves, restMoves, rivalSides, sidesOf, type Action, type GameState } from './engine.js';
import { MODES } from './modes.js';
import { HOME, SAFE, type BotLevel, type Card, type Move, type Pos } from './types.js';

/**
 * Bot levels:
 *  Easy   - any legal move at random.
 *  Normal - pushes its own pawns as far as it can, ignores rivals.
 *  Hard   - also values bumping rivals, riding slides and reaching safety.
 *  Expert - Hard plus it avoids parking right in front of rivals, aims Rebounds and swaps at the leader,
 *           and in Strategy keeps its Rebounds and 4s for the right moment.
 */
interface W { rival: number; danger: boolean; noise: number }
const WEIGHTS: Record<BotLevel, W> = { 0: { rival: 0, danger: false, noise: 0 }, 1: { rival: 0, danger: false, noise: 4 }, 2: { rival: 1, danger: false, noise: 1.5 }, 3: { rival: 1.4, danger: true, noise: 0 } };

function score(P: Pos[][], mine: number[], rivals: number[], w: W) {
  let v = 0;
  for (const side of mine) for (const c of P[side]) {
    v += 66 - remaining(side, c);
    if (c === HOME) v += 12; else if (c >= SAFE) v += 5;
  }
  for (const o of rivals) for (const c of P[o]) v -= (w.rival * (66 - remaining(o, c))) / 2;
  if (w.danger) for (const side of mine) for (const c of P[side]) {
    if (c < 0 || c >= TRACK) continue;
    for (const o of rivals) for (const oc of P[o]) {
      if (oc < 0 || oc >= TRACK) continue;
      const d = (c - oc + TRACK) % TRACK;
      if (d >= 1 && d <= 12) v -= d === 4 ? 1 : 3;
    }
  }
  return v;
}

function value(s: GameState, seat: number, m: Move, w: W): number {
  const mine = sidesOf(s, seat), rivals = rivalSides(s, seat);
  const base = score(s.pawns, mine, rivals, w);
  const after = applyMove(s, m.side, m).pawns;
  if (m.kind === 'split') {
    const t = { ...s, pawns: after };
    const rest = restMoves(t, seat, 7 - m.split!, [m.side, m.k]);
    if (!rest.length) return -1e9;
    return Math.max(...rest.map(r => score(applyMove(t, r.side, r).pawns, mine, rivals, w))) - base;
  }
  return score(after, mine, rivals, w) - base;
}

function best(s: GameState, seat: number, moves: Move[], level: BotLevel, rnd: () => number): { i: number; v: number } {
  if (level === 0) return { i: Math.floor(rnd() * moves.length), v: 0 };
  const w = WEIGHTS[level];
  let bi = 0, bv = -Infinity;
  moves.forEach((m, i) => { const v = value(s, seat, m, w) + rnd() * w.noise; if (v > bv) { bv = v; bi = i; } });
  return { i: bi, v: bv };
}

/** Cards Expert would rather keep in hand (Strategy): special cards are worth holding. */
const KEEP: Partial<Record<string, number>> = { R: 8, 4: 4, 11: 3, 7: 2, 10: 2 };
const THROW: Card[] = [12, 8, 5, 3, 1, 2, 10, 7, 11, 4, 'R'];

/** The bot's next action for this seat, or null if it has nothing to do. Never mutates the state. */
export function botAction(s: GameState, level: BotLevel, seat: number, rnd: () => number = Math.random): Action | null {
  const ph = s.phase;
  if (s.cur !== seat || ph.k === 'over') return null;
  if (ph.k === 'draw') return { t: 'draw' };
  if (ph.k === 'pick') {
    const hand = s.players[seat].hand;
    if (!anyPlayable(s, seat)) {
      const h = level === 0 ? Math.floor(rnd() * hand.length) : hand.findIndex(c => c === THROW.find(t => hand.includes(t)));
      return { t: 'discard', h: Math.max(0, h) };
    }
    let bh = -1, bv = -Infinity;
    hand.forEach((c, h) => {
      const moves = legalMoves(s, seat, c);
      if (!moves.length) return;
      let v = level === 0 ? rnd() : best(s, seat, moves, level, rnd).v;
      if (level === 3) v -= KEEP[String(c)] ?? 0;
      if (v > bv) { bv = v; bh = h; }
    });
    return { t: 'select', h: bh };
  }
  if (ph.k === 'move' || ph.k === 'split2') {
    const b = best(s, seat, ph.moves, level, rnd);
    if (ph.k === 'move' && ph.canPass && level >= 2 && b.v < 0) return { t: 'pass' };
    return { t: 'move', i: b.i };
  }
  return null;
}

export const BOT_HAND_SIZE = (s: GameState) => MODES[s.rules.mode].hand;
