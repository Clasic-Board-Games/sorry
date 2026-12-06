import { describe, expect, it } from 'vitest';
import {
  DECK_SIZE, HOME, MODES, PRESETS, SAFE, START, apply, applyMove, botAction, createGame, entrySquare, exitSquare, ladderFor,
  legalMoves, sanitizeTable, viewFor, type BotLevel, type Card, type GameState, type ModeId,
} from '../src/index.js';

const people = (n: number, level: BotLevel = 1) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, bot: true, level }));
const game = (mode: ModeId, n = 4, extra: Partial<GameState['rules']> = {}, seed = 7) =>
  createGame({ rules: { ...PRESETS[mode].rules, ...extra }, ladder: mode, players: people(n), seed });

function seeded(seed: number) { let x = seed; return () => ((x = (x * 1103515245 + 12345) % 2 ** 31) / 2 ** 31); }

function cardsInPlay(s: GameState) { return s.deck.length + s.discard.length + s.players.reduce((t, p) => t + p.hand.length, 0) + (s.phase.k === 'move' && s.phase.h === null && s.phase.card !== null ? 1 : 0) + (s.phase.k === 'split2' && s.phase.h === null ? 1 : 0); }

function checkBoard(s: GameState) {
  const seen = new Set<string>();
  s.pawns.forEach((arr, side) => arr.forEach(c => {
    if (c === START || c === HOME) return;
    const key = c >= SAFE ? `${side}:${c}` : String(c);
    expect(seen.has(key), `two pawns on ${key}`).toBe(false);
    seen.add(key);
  }));
}

function play(s: GameState, levels: BotLevel[], rnd = seeded(s.seed)) {
  let steps = 0;
  while (s.phase.k !== 'over') {
    const a = botAction(s, levels[s.cur], s.cur, rnd);
    expect(a).toBeTruthy();
    const r = apply(s, s.cur, a!);
    if (!r.ok) throw new Error(`${r.error} ${JSON.stringify(a)} ${JSON.stringify(s.phase)}`);
    checkBoard(s);
    expect(cardsInPlay(s)).toBe(DECK_SIZE);
    if (++steps > 20000) throw new Error('game did not finish');
  }
  return steps;
}

describe('full games', () => {
  for (const mode of Object.keys(MODES) as ModeId[]) {
    for (const n of mode === 'partners' ? [4] : [2, 3, 4]) {
      it(`${mode} with ${n} players finishes at every bot level and keeps every card`, () => {
        for (let seed = 1; seed <= 6; seed++) {
          const s = game(mode, n, {}, seed);
          play(s, Array.from({ length: n }, (_, i) => ((seed + i) % 4) as BotLevel));
          expect(s.final).toHaveLength(n);
          expect(s.final!.some(f => f.place === 1)).toBe(true);
          const w = s.winner!;
          const sides = mode === 'partners' ? [s.players[w].side, s.players[(w + 2) % 4].side] : [s.players[w].side];
          sides.forEach(side => expect(s.pawns[side].every(c => c === HOME)).toBe(true));
        }
      });
    }
  }
  it('Expert beats Easy most of the time', () => {
    let wins = 0;
    for (let seed = 1; seed <= 30; seed++) { const s = game('modern', 2, {}, seed * 13); play(s, [3, 0]); if (s.winner === 0) wins++; }
    expect(wins).toBeGreaterThan(18);
  });
  it('short game house rule: 2 pawns and a loose finish', () => {
    const s = game('modern', 3, { pawns: 2, looseHome: true });
    expect(ladderFor(s.rules)).toBeNull();
    play(s, [1, 1, 1]);
    expect(s.pawns[s.players[s.winner!].side]).toEqual([HOME, HOME]);
  });
});

/** A game where it is seat 0's turn and we set the board and card by hand. */
function setup(mode: ModeId, n: number, pawns: Record<number, number[]>, card: Card) {
  const s = game(mode, n);
  Object.entries(pawns).forEach(([side, arr]) => { s.pawns[+side] = arr; });
  return { s, moves: legalMoves(s, 0, card) };
}

describe('cards', () => {
  it('Modern: any forward card leaves Start, Classic only 1 or 2', () => {
    expect(setup('modern', 2, { 0: [START, START, START] }, 5).moves.map(m => m.kind)).toEqual(['exit']);
    expect(setup('classic', 2, { 0: [START, START, START, START] }, 5).moves).toEqual([]);
    expect(setup('classic', 2, { 0: [START, START, START, START] }, 2).moves[0].path).toEqual([exitSquare(0)]);
  });
  it('4 moves back and can swing a pawn just behind its own safety lane', () => {
    const { moves } = setup('modern', 2, { 0: [exitSquare(0), START, START] }, 4);
    expect(moves).toHaveLength(1);
    expect(moves[0].path.at(-1)).toBe(0);
  });
  it('exact count to Home, unless the easy-finish rule is on', () => {
    const near = SAFE + 3; // 2 squares from Home
    expect(setup('modern', 2, { 0: [near, HOME, HOME] }, 3).moves).toEqual([]);
    expect(setup('modern', 2, { 0: [near, HOME, HOME] }, 2).moves[0].path.at(-1)).toBe(HOME);
    const s = game('modern', 2, { looseHome: true }); s.pawns[0] = [near, HOME, HOME];
    expect(legalMoves(s, 0, 5)[0].path.at(-1)).toBe(HOME);
  });
  it('pawns turn into their own safety lane and cannot back into it', () => {
    const fwd = setup('modern', 2, { 0: [entrySquare(0) - 1, START, START] }, 3).moves.find(m => m.kind === 'move')!;
    expect(fwd.path).toEqual([entrySquare(0), SAFE, SAFE + 1]);
    const back = setup('modern', 2, { 0: [SAFE + 1, START, START] }, 4).moves[0];
    expect(back.path).toEqual([SAFE, entrySquare(0), entrySquare(0) - 1, entrySquare(0) - 2]);
  });
  it('cannot land on your own pawn', () => {
    expect(setup('modern', 2, { 0: [10, 13, START] }, 3).moves.filter(m => m.k === 0)).toEqual([]);
  });
  it('Rebound! takes a rival square from Start; Modern may move 4 instead', () => {
    const c = setup('classic', 2, { 0: [START, 20, HOME, HOME], 2: [33, START, START, START] }, 'R');
    expect(c.moves.map(m => m.kind)).toEqual(['rebound']);
    const r = applyMove(c.s, 0, c.moves[0]);
    expect(r.pawns[2][0]).toBe(START);
    expect(r.pawns[0][0]).toBe(33);
    const m = setup('modern', 2, { 0: [START, 20, HOME], 2: [33, START, START] }, 'R');
    expect(m.moves.map(x => x.kind).sort()).toEqual(['move', 'rebound']);
  });
  it('11 can swap with a rival on the track but not in a safety lane', () => {
    const { moves } = setup('modern', 2, { 0: [20, START, START], 2: [40, SAFE + 1, START] }, 11);
    expect(moves.filter(m => m.kind === 'swap').map(m => m.tgt)).toEqual([[2, 0]]);
  });
  it('10 is forward 10 or back 1', () => {
    expect(setup('modern', 2, { 0: [20, START, START] }, 10).moves.filter(m => m.k === 0).map(m => m.path.at(-1))).toEqual([30, 19]);
  });
  it('7 splits between two pawns', () => {
    const { s, moves } = setup('modern', 2, { 0: [20, 40, START] }, 7);
    const split = moves.filter(m => m.kind === 'split');
    expect(split.map(m => m.split)).toEqual([1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6]);
    s.phase = { k: 'move', card: 7, moves, canPass: false, h: null };
    expect(apply(s, 0, { t: 'move', i: moves.indexOf(split[2]) }).ok).toBe(true);
    expect(s.phase.k).toBe('split2');
    if (s.phase.k !== 'split2') return;
    expect(s.phase.moves.map(m => [m.k, m.path.length])).toEqual([[1, 4]]);
    apply(s, 0, { t: 'move', i: 0 });
    expect(s.pawns[0]).toEqual([23, 44, START]);
    expect(s.cur).toBe(1);
  });
  it('slides: land on a rival-coloured triangle, zoom to the end, bump everything on it (even your own)', () => {
    // Side 1 slide runs 24..28. Our pawn lands on 24; a rival on 26 and our own pawn on 27 go home.
    const { s, moves } = setup('modern', 2, { 0: [21, 27, START], 2: [26, START, START] }, 3);
    const m = moves.find(x => x.k === 0)!;
    const r = applyMove(s, 0, m);
    expect(r.slid).toEqual({ from: 24, to: 28 });
    expect(r.pawns[0]).toEqual([28, START, START]);
    expect(r.pawns[2][0]).toBe(START);
    // Your own colour's slide does nothing.
    const own = applyMove(s, 0, { side: 0, k: 0, kind: 'move', path: [9], label: '' });
    expect(own.slid).toBeNull();
  });
  it('Classic 2 gives another turn', () => {
    const s = game('classic', 2);
    s.deck.push(2);
    apply(s, 0, { t: 'draw' });
    expect(s.phase.k).toBe('move');
    apply(s, 0, { t: 'move', i: 0 });
    expect(s.cur).toBe(0);
  });
  it('Partners move either colour and win together', () => {
    const { moves } = setup('partners', 4, { 0: [HOME, HOME, HOME, HOME], 2: [START, 50, START, START] }, 1);
    expect(new Set(moves.map(m => m.side))).toEqual(new Set([2]));
  });
});

describe('strategy and views', () => {
  it('deals 5 cards, keeps hands secret, and scores points', () => {
    const s = game('strategy', 3);
    expect(s.players.every(p => p.hand.length === 5)).toBe(true);
    const v = viewFor(s, 1);
    expect(v.you!.hand).toHaveLength(5);
    expect(JSON.stringify(v.players)).not.toContain('"hand"');
    expect(viewFor(s, null).you).toBeNull();
    play(s, [3, 2, 1]);
    const w = s.final!.find(f => f.seat === s.winner)!;
    expect(w.homePts).toBe(20);
    expect(w.bonus).toBeGreaterThan(0);
    s.final!.forEach(f => expect(f.total).toBe(f.homePts + f.bumpPts + f.bonus));
  });
  it('only the player on turn sees the moves', () => {
    const s = game('modern', 3);
    apply(s, 0, { t: 'draw' });
    if (s.phase.k === 'move') expect((viewFor(s, 1).phase as any).moves).toEqual([]);
  });
  it('sanitizes table settings and ranks only standard rules', () => {
    const t = sanitizeTable({ mode: 'partners', players: 2, pawns: 9 });
    expect(t.players).toBe(4);
    expect(t.pawns).toBe(4);
    expect(ladderFor(sanitizeTable({ mode: 'modern' }))).toBe('modern');
    expect(ladderFor(sanitizeTable({ mode: 'modern', pawns: 4 }))).toBeNull();
  });
});
