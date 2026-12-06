import { SIDE_NAMES, SLIDE_AT, TRACK, exitSquare, remaining, walk } from './board.js';
import { MODES, type LadderId, type Rules } from './modes.js';
import { HOME, START, type BotLevel, type Card, type Move, type Pos } from './types.js';

export interface SeatStats { bumps: number; bumped: number; slides: number; rebounds: number; swaps: number; turns: number }
export interface PlayerState {
  id: string; name: string; bot: boolean; level: BotLevel;
  /** Board colour: 0 Red, 1 Blue, 2 Yellow, 3 Green. */
  side: number;
  /** Strategy mode only. */
  hand: Card[];
  stats: SeatStats;
}
export interface LogLine { at: number; seat: number; text: string }
/** The last thing that moved, so clients can animate it. `seq` goes up by one for every move. */
export interface LastMove {
  seq: number; seat: number; side: number; k: number; kind: Move['kind'];
  from: Pos; path: Pos[]; slid: { from: number; to: number } | null; bumped: [number, number][]; swap: [number, number] | null;
}
export type Phase =
  | { k: 'draw' }
  | { k: 'pick' }
  | { k: 'move'; card: Card | null; moves: Move[]; canPass: boolean; h: number | null }
  | { k: 'split2'; card: 7; moves: Move[]; h: number | null }
  | { k: 'over'; reason: string };
export interface FinalSeat {
  seat: number; place: number; total: number; home: number; bumps: number;
  /** Strategy: points for pawns Home, bumps and the winner's bonus. */
  homePts: number; bumpPts: number; bonus: number;
}
export interface GameState {
  rules: Rules;
  ladder: LadderId | null;
  players: PlayerState[];
  /** Pawn positions by colour (side). Colours not in play are empty arrays. */
  pawns: Pos[][];
  deck: Card[];
  discard: Card[];
  cur: number;
  phase: Phase;
  /** The card last drawn or played (shown face up). */
  shown: Card | null;
  round: number;
  turns: number;
  seed: number;
  rng: number;
  log: LogLine[];
  last: LastMove | null;
  seq: number;
  winner: number | null;
  final: FinalSeat[] | null;
  startedAt: number;
  endedAt: number | null;
}

export type Action =
  | { t: 'draw' }
  | { t: 'select'; h: number }
  | { t: 'discard'; h: number }
  | { t: 'move'; i: number }
  | { t: 'pass' };

const DECK: Card[] = [1, 1, 1, 1, 1, ...([2, 3, 4, 5, 7, 8, 10, 11, 12, 'R'] as Card[]).flatMap(c => [c, c, c, c])];
export const DECK_SIZE = DECK.length;
export const cardName = (c: Card) => (c === 'R' ? 'Rebound!' : String(c));

/* ------------------------------------------------------------------ helpers */

function rand(s: GameState) {
  // mulberry32
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle<T>(s: GameState, a: T[]) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const sidesForCount = (n: number) => (n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3]);
export const isTeams = (s: GameState) => MODES[s.rules.mode].teams;
/** Team id of a seat: partners pair seats across the table (0+2, 1+3); otherwise every seat is its own team. */
export const teamOf = (s: GameState, seat: number) => (isTeams(s) ? seat % 2 : seat);
/** Colours a seat may move, its own first. */
export function sidesOf(s: GameState, seat: number): number[] {
  const own = s.players[seat].side;
  return isTeams(s) ? [own, s.players[(seat + 2) % 4].side] : [own];
}
/** Colours of everyone not on this seat's team. */
export function rivalSides(s: GameState, seat: number): number[] {
  const mine = sidesOf(s, seat);
  return s.players.map(p => p.side).filter(x => !mine.includes(x));
}
const say = (s: GameState, seat: number, text: string, at = Date.now()) => { s.log.push({ at, seat, text }); if (s.log.length > 80) s.log.shift(); };
const nameOf = (s: GameState, side: number) => s.players.find(p => p.side === side)?.name ?? SIDE_NAMES[side];

/* ------------------------------------------------------------------ setup */

export function createGame(o: { rules: Rules; ladder: LadderId | null; players: { id: string; name: string; bot: boolean; level: BotLevel }[]; seed?: number; now?: number }): GameState {
  const n = o.players.length;
  const sides = sidesForCount(n);
  const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
  const s: GameState = {
    rules: o.rules, ladder: o.ladder,
    players: o.players.map((p, i) => ({ ...p, side: sides[i], hand: [], stats: { bumps: 0, bumped: 0, slides: 0, rebounds: 0, swaps: 0, turns: 0 } })),
    pawns: [0, 1, 2, 3].map(side => (sides.includes(side) ? Array(o.rules.pawns).fill(START) : [])),
    deck: [], discard: [], cur: 0, phase: { k: 'draw' }, shown: null, round: 1, turns: 0, seed, rng: seed, log: [], last: null, seq: 0,
    winner: null, final: null, startedAt: o.now ?? Date.now(), endedAt: null,
  };
  s.deck = shuffle(s, DECK.slice());
  const M = MODES[o.rules.mode];
  if (M.hand) { s.players.forEach(p => { for (let i = 0; i < M.hand; i++) p.hand.push(draw(s)); }); s.phase = { k: 'pick' }; }
  say(s, -1, `${M.label} rules. ${s.players[0].name} goes first.`, s.startedAt);
  return s;
}

function draw(s: GameState): Card {
  if (!s.deck.length) { s.deck = shuffle(s, s.discard); s.discard = []; }
  if (!s.deck.length) s.deck = shuffle(s, DECK.slice()); // only if every card is in hands, which can't happen with 4 players
  return s.deck.pop()!;
}

/* ------------------------------------------------------------------ moves */

/** Every legal move for this seat with this card (the 7's second half is generated later, by restMoves). */
export function legalMoves(s: GameState, seat: number, card: Card): Move[] {
  const M = MODES[s.rules.mode], loose = s.rules.looseHome;
  const P = s.pawns, rivals = rivalSides(s, seat);
  const res: Move[] = [];
  const isFwd = typeof card === 'number' && card !== 4;
  const rivalTrack = () => rivals.flatMap(o => P[o].map((c, k) => [o, k, c] as const).filter(x => x[2] >= 0 && x[2] < TRACK));
  for (const side of sidesOf(s, seat)) {
    const ownAt = (c: Pos) => c >= 0 && c !== HOME && P[side].includes(c);
    let exited = false, rebounded = false;
    P[side].forEach((c, k) => {
      if (c === START) {
        const canExit = M.startAny ? isFwd : card === 1 || card === 2;
        if (canExit && !exited && !ownAt(exitSquare(side))) { exited = true; res.push({ side, k, kind: 'exit', path: [exitSquare(side)], label: 'Out' }); }
        if (card === 'R' && !rebounded) { rebounded = true; for (const [o, ok, oc] of rivalTrack()) res.push({ side, k, kind: 'rebound', path: [oc], label: 'R!', tgt: [o, ok] }); }
        return;
      }
      if (c === HOME) return;
      const add = (n: number, dir: 1 | -1, kind: Move['kind'], label: string) => {
        const p = walk(side, c, n, dir, loose);
        if (p && !ownAt(p[p.length - 1])) res.push({ side, k, kind, path: p, label });
      };
      if (card === 'R') { if (M.reboundFour) add(4, 1, 'move', '+4'); return; }
      if (card === 4) return add(4, -1, 'back', '−4');
      if (card === 10) { add(10, 1, 'move', '+10'); add(1, -1, 'back', '−1'); return; }
      if (card === 11) {
        add(11, 1, 'move', '+11');
        if (c < TRACK) for (const [o, ok, oc] of rivalTrack()) res.push({ side, k, kind: 'swap', path: [oc], label: 'Swap', tgt: [o, ok] });
        return;
      }
      if (card === 7) {
        add(7, 1, 'move', '+7');
        for (let a = 1; a <= 6; a++) {
          const p = walk(side, c, a, 1);
          if (!p) break;
          if (ownAt(p[a - 1])) continue;
          const m: Move = { side, k, kind: 'split', path: p, label: String(a), split: a };
          const after = { ...s, pawns: applyMove(s, side, m).pawns };
          if (restMoves(after, seat, 7 - a, [side, k]).length) res.push(m);
        }
        return;
      }
      add(card, 1, 'move', '+' + card);
    });
  }
  return res;
}

/** Second half of a split 7: move a different pawn of your team `n` squares forward. */
export function restMoves(s: GameState, seat: number, n: number, not: [number, number]): Move[] {
  const res: Move[] = [];
  for (const side of sidesOf(s, seat)) {
    const own = s.pawns[side];
    own.forEach((c, k) => {
      if ((side === not[0] && k === not[1]) || c === START || c === HOME) return;
      const p = walk(side, c, n, 1, s.rules.looseHome);
      const end = p?.[p.length - 1];
      if (p && !(end! >= 0 && end !== HOME && own.includes(end!))) res.push({ side, k, kind: 'move', path: p, label: '+' + n });
    });
  }
  return res;
}

/** Where everything ends up after a move: bumps on landing, slides (bumping all on them), swaps. Pure. */
export function applyMove(s: Pick<GameState, 'pawns'>, side: number, m: Move) {
  const P = s.pawns.map(a => a.slice());
  const bumped: [number, number][] = [];
  let slid: { from: number; to: number } | null = null;
  let land = m.path[m.path.length - 1];
  const from = P[side][m.k];
  if (m.kind === 'swap') { const [o, ok] = m.tgt!; P[o][ok] = from; }
  else if (land >= 0 && land < TRACK) {
    P.forEach((arr, o) => { if (o !== side) arr.forEach((c, i) => { if (c === land) { arr[i] = START; bumped.push([o, i]); } }); });
  }
  const sl = land >= 0 && land < TRACK ? SLIDE_AT[land] : undefined;
  if (sl && sl.side !== side) {
    P.forEach((arr, o) => arr.forEach((c, i) => {
      if (c > sl.from && c <= sl.to && !(o === side && i === m.k)) { arr[i] = START; bumped.push([o, i]); }
    }));
    slid = { from: sl.from, to: sl.to };
    land = sl.to;
  }
  P[side][m.k] = land;
  return { pawns: P, bumped, slid, from };
}

/* ------------------------------------------------------------------ turns */

export const canAct = (s: GameState, seat: number) => s.phase.k !== 'over' && s.cur === seat;
export const anyPlayable = (s: GameState, seat: number) => s.players[seat].hand.some(c => legalMoves(s, seat, c).length > 0);

export function apply(s: GameState, seat: number, a: Action, now = Date.now()): { ok: true } | { ok: false; error: string } {
  if (!canAct(s, seat)) return { ok: false, error: 'It is not your turn' };
  const M = MODES[s.rules.mode], p = s.players[seat], ph = s.phase;
  switch (a?.t) {
    case 'draw': {
      if (ph.k !== 'draw') return { ok: false, error: M.hand ? 'Pick a card from your hand' : 'Finish your move first' };
      const card = draw(s);
      s.shown = card;
      const moves = legalMoves(s, seat, card);
      if (!moves.length) {
        say(s, seat, `${p.name} drew ${cardName(card)}: no move, turn passes.`, now);
        s.discard.push(card);
        endTurn(s, M.drawAgain && card === 2, now);
        return { ok: true };
      }
      s.phase = { k: 'move', card, moves, canPass: card === 11 && moves.every(m => m.kind === 'swap'), h: null };
      return { ok: true };
    }
    case 'select': {
      if (!M.hand || (ph.k !== 'pick' && !(ph.k === 'move' && ph.h !== null))) return { ok: false, error: 'You can’t pick a card now' };
      const h = Number(a.h);
      const card = p.hand[h];
      if (card === undefined) return { ok: false, error: 'No such card' };
      const moves = legalMoves(s, seat, card);
      if (!moves.length) return { ok: false, error: `${cardName(card)} can’t move any pawn right now` };
      s.phase = { k: 'move', card, moves, canPass: card === 11 && moves.every(m => m.kind === 'swap'), h };
      return { ok: true };
    }
    case 'discard': {
      if (!M.hand || (ph.k !== 'pick' && !(ph.k === 'move' && ph.h !== null))) return { ok: false, error: 'You can’t throw away a card now' };
      if (anyPlayable(s, seat)) return { ok: false, error: 'You have a card that can move, so you must play' };
      const h = Number(a.h);
      if (p.hand[h] === undefined) return { ok: false, error: 'No such card' };
      const [card] = p.hand.splice(h, 1);
      s.discard.push(card);
      s.shown = card;
      p.hand.push(draw(s));
      say(s, seat, `${p.name} couldn’t move and threw away a ${cardName(card)}.`, now);
      endTurn(s, false, now);
      return { ok: true };
    }
    case 'pass': {
      if (ph.k !== 'move' || !ph.canPass) return { ok: false, error: 'You have to move' };
      say(s, seat, `${p.name} chose not to swap.`, now);
      finishPlay(s, seat, ph.card!, ph.h, now);
      return { ok: true };
    }
    case 'move': {
      if (ph.k !== 'move' && ph.k !== 'split2') return { ok: false, error: M.hand ? 'Pick a card first' : 'Draw a card first' };
      const m = ph.moves[Number(a.i)];
      if (!m) return { ok: false, error: 'That move is not allowed' };
      doMove(s, seat, m, now);
      if (teamDone(s, seat)) {
        const card = ph.k === 'split2' ? 7 : ph.card!;
        if (ph.h !== null) p.hand.splice(ph.h, 1);
        s.discard.push(card);
        s.shown = card;
        win(s, seat, now);
        return { ok: true };
      }
      if (m.kind === 'split') {
        const rest = restMoves(s, seat, 7 - m.split!, [m.side, m.k]);
        if (rest.length) { s.phase = { k: 'split2', card: 7, moves: rest, h: ph.h }; return { ok: true }; }
      }
      finishPlay(s, seat, ph.k === 'split2' ? 7 : ph.card!, ph.h, now);
      return { ok: true };
    }
  }
  return { ok: false, error: 'Unknown action' };
}

function doMove(s: GameState, seat: number, m: Move, now: number) {
  const p = s.players[seat];
  const r = applyMove(s, m.side, m);
  s.pawns = r.pawns;
  s.seq++;
  s.last = { seq: s.seq, seat, side: m.side, k: m.k, kind: m.kind, from: r.from, path: m.path, slid: r.slid, bumped: r.bumped, swap: m.kind === 'swap' ? m.tgt! : null };
  const mine = m.side === p.side ? '' : ` ${SIDE_NAMES[m.side]}’s pawn`;
  let text = m.kind === 'exit' ? `${p.name} brought${mine || ' a pawn'} out of Start`
    : m.kind === 'rebound' ? `${p.name} played Rebound! on ${nameOf(s, m.tgt![0])}`
    : m.kind === 'swap' ? `${p.name} swapped places with ${nameOf(s, m.tgt![0])}`
    : `${p.name} moved${mine} ${m.kind === 'back' ? 'back ' : ''}${m.path.length}`;
  if (m.kind === 'rebound') p.stats.rebounds++;
  if (m.kind === 'swap') p.stats.swaps++;
  if (r.slid) { p.stats.slides++; text += ', rode a slide'; }
  r.bumped.forEach(([o]) => {
    const victim = s.players.find(x => x.side === o);
    if (victim) victim.stats.bumped++;
    if (!sidesOf(s, seat).includes(o)) p.stats.bumps++;
  });
  const told = m.kind === 'rebound' ? r.bumped.slice(1) : r.bumped;
  if (told.length) text += `, bumped ${[...new Set(told.map(([o]) => nameOf(s, o)))].join(' and ')}`;
  if (s.pawns[m.side][m.k] === HOME) text += ', reached Home';
  say(s, seat, text + '.', now);
}

function finishPlay(s: GameState, seat: number, card: Card, h: number | null, now: number) {
  const M = MODES[s.rules.mode], p = s.players[seat];
  if (M.hand && h !== null) { p.hand.splice(h, 1); p.hand.push(draw(s)); }
  s.discard.push(card);
  s.shown = card;
  endTurn(s, M.drawAgain && card === 2, now);
}

function endTurn(s: GameState, again: boolean, now: number) {
  s.players[s.cur].stats.turns++;
  s.turns++;
  if (again) say(s, s.cur, `${s.players[s.cur].name} played a 2 and goes again.`, now);
  else { s.cur = (s.cur + 1) % s.players.length; if (s.cur === 0) s.round++; }
  s.phase = MODES[s.rules.mode].hand ? { k: 'pick' } : { k: 'draw' };
}

function teamDone(s: GameState, seat: number) {
  return sidesOf(s, seat).every(side => s.pawns[side].every(c => c === HOME));
}

const homeCount = (s: GameState, side: number) => s.pawns[side].filter(c => c === HOME).length;
const left = (s: GameState, side: number) => s.pawns[side].reduce((t, c) => t + remaining(side, c), 0);

function win(s: GameState, seat: number, now: number) {
  const M = MODES[s.rules.mode];
  s.winner = seat;
  s.endedAt = now;
  const team = isTeams(s);
  const who = team ? `${s.players[seat].name} and ${s.players[(seat + 2) % 4].name}` : s.players[seat].name;
  s.phase = { k: 'over', reason: `${who} got every pawn Home` };
  say(s, -1, `${who} win${team ? '' : 's'}!`, now);
  const rows = s.players.map((p, i) => {
    const home = homeCount(s, p.side);
    let homePts = 0, bumpPts = 0, bonus = 0, total: number;
    if (M.hand) {
      homePts = 5 * home; bumpPts = p.stats.bumps;
      if (i === seat) {
        const rivals = s.players.filter((_, j) => j !== seat).map(q => homeCount(s, q.side));
        bonus = rivals.reduce((t, h) => t + 2 * (s.rules.pawns - h), 0);
        const most = Math.max(0, ...rivals);
        bonus += most === 0 ? 30 : most <= 1 ? 20 : most <= 2 ? 10 : 0;
      }
      total = homePts + bumpPts + bonus;
    } else total = home;
    return { seat: i, home, bumps: p.stats.bumps, homePts, bumpPts, bonus, total, key: 0, place: 0 };
  });
  // Ranking key: Strategy by points; otherwise the winning team first, then pawns Home, then squares left.
  const teamKey = (i: number) => {
    const sides = team ? [s.players[i].side, s.players[(i + 2) % 4].side] : [s.players[i].side];
    const h = sides.reduce((t, x) => t + homeCount(s, x), 0), l = sides.reduce((t, x) => t + left(s, x), 0);
    return (teamOf(s, i) === teamOf(s, seat) ? 1e6 : 0) + h * 1000 - l;
  };
  rows.forEach(r => { r.key = M.hand ? r.total * 1000 + r.home : teamKey(r.seat); });
  const sorted = [...rows].sort((a, b) => b.key - a.key);
  sorted.forEach((r, i) => { r.place = i > 0 && sorted[i - 1].key === r.key ? sorted[i - 1].place : team ? (teamOf(s, r.seat) === teamOf(s, seat) ? 1 : 2) : i + 1; });
  if (team) rows.forEach(r => { r.place = teamOf(s, r.seat) === teamOf(s, seat) ? 1 : 2; });
  s.final = rows.map(({ key: _k, ...r }) => r);
}
