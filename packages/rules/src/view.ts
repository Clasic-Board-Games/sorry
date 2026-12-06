import { MODES, type LadderId, type Rules } from './modes.js';
import { teamOf, type FinalSeat, type GameState, type LastMove, type LogLine, type Phase, type SeatStats } from './engine.js';
import type { Card, Pos } from './types.js';

export interface SeatView { id: string; name: string; bot: boolean; level: number; side: number; team: number; handCount: number; home: number; stats: SeatStats }
export interface YourView { seat: number; hand: Card[]; canAct: boolean }
export interface GameView {
  rules: Rules;
  ladder: LadderId | null;
  players: SeatView[];
  you: YourView | null;
  pawns: Pos[][];
  deck: number;
  discard: number;
  shown: Card | null;
  cur: number;
  phase: Phase;
  round: number;
  last: LastMove | null;
  log: LogLine[];
  winner: number | null;
  final: FinalSeat[] | null;
}

/** What one seat (or a spectator, seat null) may see. Hands stay private, and only the player on turn sees their moves. */
export function viewFor(s: GameState, seat: number | null): GameView {
  const M = MODES[s.rules.mode];
  let phase: Phase = s.phase;
  if ((phase.k === 'move' || phase.k === 'split2') && seat !== s.cur) {
    // Strategy: a card picked from the hand stays secret until it is played.
    phase = phase.k === 'move' ? { ...phase, moves: [], card: M.hand ? null : phase.card } : { ...phase, moves: [] };
  }
  return {
    rules: s.rules,
    ladder: s.ladder,
    players: s.players.map((p, i) => ({ id: p.id, name: p.name, bot: p.bot, level: p.level, side: p.side, team: teamOf(s, i), handCount: p.hand.length, home: s.pawns[p.side].filter(c => c === 200).length, stats: p.stats })),
    you: seat !== null ? { seat, hand: s.players[seat].hand.slice(), canAct: s.phase.k !== 'over' && s.cur === seat } : null,
    pawns: s.pawns,
    deck: s.deck.length,
    discard: s.discard.length,
    shown: s.shown,
    cur: s.cur,
    phase,
    round: s.round,
    last: s.last,
    log: s.log.slice(-40),
    winner: s.winner,
    final: s.final,
  };
}
