import type { BotLevel, ModeId } from './types.js';

/** Everything the host can set for a table. Only RULE_KEYS decide whether a table is ranked. */
export interface Rules {
  mode: ModeId;
  /** Pawns per player: 3 in Modern, 4 in the other modes. A 2-pawn short game is a casual house rule. */
  pawns: number;
  /** House rule (kids): Home doesn't need an exact count; a pawn that would overshoot stops at Home. */
  looseHome: boolean;
}

export interface TableSettings extends Rules { name: string; players: number; ranked: boolean }

export const RULE_KEYS = ['mode', 'pawns', 'looseHome'] as const satisfies readonly (keyof Rules)[];

export interface ModeDef {
  id: ModeId;
  label: string;
  blurb: string;
  ages: string;
  minutes: string;
  minPlayers: number;
  maxPlayers: number;
  /** Any forward card (not just 1 or 2) lets a pawn out of Start. */
  startAny: boolean;
  /** The Rebound! card may instead move one of your pawns 4 forward. */
  reboundFour: boolean;
  /** Drawing (or playing) a 2 gives you another turn. */
  drawAgain: boolean;
  /** Play from a hand of 5 cards instead of drawing one. Points decide the winner. */
  hand: number;
  teams: boolean;
  defaults: Rules;
}

export const MODES: Record<ModeId, ModeDef> = {
  modern: {
    id: 'modern', label: 'Modern', blurb: 'Today’s rules: 3 pawns, any forward card leaves Start, Rebound can move 4.', ages: '6+', minutes: '20–30',
    minPlayers: 2, maxPlayers: 4, startAny: true, reboundFour: true, drawAgain: false, hand: 0, teams: false,
    defaults: { mode: 'modern', pawns: 3, looseHome: false },
  },
  classic: {
    id: 'classic', label: 'Classic', blurb: 'The original: 4 pawns, only a 1 or 2 leaves Start, and a 2 draws again.', ages: '6+', minutes: '30–45',
    minPlayers: 2, maxPlayers: 4, startAny: false, reboundFour: false, drawAgain: true, hand: 0, teams: false,
    defaults: { mode: 'classic', pawns: 4, looseHome: false },
  },
  partners: {
    id: 'partners', label: 'Partners', blurb: 'Two teams of two, partners sit across. Move your own or your partner’s pawns.', ages: '8+', minutes: '30–45',
    minPlayers: 4, maxPlayers: 4, startAny: false, reboundFour: false, drawAgain: true, hand: 0, teams: true,
    defaults: { mode: 'partners', pawns: 4, looseHome: false },
  },
  strategy: {
    id: 'strategy', label: 'Strategy', blurb: 'Hold a hand of 5 and pick your card each turn. Score points for pawns home and bumps.', ages: '10+', minutes: '30–45',
    minPlayers: 2, maxPlayers: 4, startAny: false, reboundFour: false, drawAgain: true, hand: 5, teams: false,
    defaults: { mode: 'strategy', pawns: 4, looseHome: false },
  },
};

export type LadderId = ModeId;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const BOT_LEVELS = ['Easy', 'Normal', 'Hard', 'Expert'] as const;
export const BOT_BLURB: Record<BotLevel, string> = { 0: 'Easy: plays at random', 1: 'Normal: moves its leader', 2: 'Hard: hunts bumps and slides', 3: 'Expert: saves Rebounds, guards home' };

/** Ranked presets: one per mode with its standard rules. Each has its own ladder. */
export const PRESETS: Record<LadderId, { label: string; desc: string; rules: Rules }> = Object.fromEntries(
  Object.values(MODES).map(m => [m.id, { label: m.label, desc: m.blurb, rules: m.defaults }]),
) as any;

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
};

/** Turn untrusted input (from a host's browser) into valid rules. Unknown keys are dropped. */
export function sanitizeRules(input: any): Rules {
  const i = input ?? {};
  const mode: ModeId = i.mode in MODES ? i.mode : 'modern';
  const d = MODES[mode].defaults;
  return { mode, pawns: clamp(i.pawns, 2, 4, d.pawns), looseHome: typeof i.looseHome === 'boolean' ? i.looseHome : d.looseHome };
}

export function sanitizeTable(input: any): TableSettings {
  const rules = sanitizeRules(input);
  const M = MODES[rules.mode];
  const name = String(input?.name ?? 'My table').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || 'My table';
  return { ...rules, name, players: clamp(input?.players, M.minPlayers, M.maxPlayers, 4), ranked: input?.ranked !== false };
}

const rulesKey = (r: Rules) => JSON.stringify(RULE_KEYS.map(k => r[k]));

/** A table is ranked only when its rules exactly match its mode's preset. Returns that ladder. */
export function ladderFor(r: Rules): LadderId | null {
  return r.mode in PRESETS && rulesKey(PRESETS[r.mode].rules) === rulesKey(r) ? r.mode : null;
}

/** Plain-language summary of the rules, shown before joining a table. */
export function rulesSummary(r: Rules): string[] {
  const M = MODES[r.mode];
  const out: string[] = [`${M.label}: ${r.pawns} pawns each. First to get them all Home wins${M.hand ? ' the round, then points decide the game' : ''}.`];
  out.push(M.hand ? `Hold ${M.hand} cards. Each turn play one and draw back up. If none can move, throw one away and draw.` : 'Each turn draw one card and move as it says. There are no dice. If you can move, you must.');
  out.push(M.startAny ? 'Any forward card brings a pawn out of Start.' : 'Only a 1 or a 2 brings a pawn out of Start.');
  out.push(M.reboundFour ? 'Rebound!: jump from Start onto a rival’s square and send them back, or move a pawn 4.' : 'Rebound!: jump from Start onto a rival’s square and send them back to their Start.');
  out.push('4 moves back. 7 can split between two pawns. 10 is forward 10 or back 1. 11 is forward 11 or swap with a rival.');
  if (M.drawAgain) out.push('A 2 gives you another turn.');
  out.push('Slides: land on the triangle of a slide that isn’t your colour and zoom to the end, bumping everyone on it.');
  if (M.teams) out.push('Partners sit across (Red + Yellow, Blue + Green). Move either colour; the first team with all 8 pawns Home wins.');
  if (M.hand) out.push('Points: 5 per pawn Home and 1 per bump. The winner adds 2 per rival pawn not Home and a 10/20/30 bonus if rivals have at most 2/1/0 pawns Home.');
  out.push(r.looseHome ? 'Easy finish: Home does not need an exact count.' : 'Home needs an exact count.');
  return out;
}
