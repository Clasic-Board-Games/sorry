// Rebound Rush on a car screen: draw a card, move a pawn, bump rivals back to Start, get every pawn Home.
import {
  apply, botAction, cardName, cellOf, createGame, HOME, MODES, pawnXY, rotate, SIDE_NAMES, SLIDES, TRACK,
  type Action, type BotLevel, type GameState, type Move, type ModeId, type Pos,
} from '../../packages/rules/src/index';
import { $, esc, run, seatsBar, sleep, type Ctx, type Game } from './kit';

const SIDE_HEX = ['#e5483b', '#2f6fe0', '#f2b705', '#1f9d5b'];
const SIDE_LIGHT = ['#f6d0cb', '#cfdcf7', '#f8e7ad', '#c9e8d6'];
const LEVEL: Record<string, BotLevel> = { easy: 0, normal: 1, hard: 2 };
const U = 100 / 16; // one board unit, in % of the board

let ctx: Ctx<GameState>;
let picked: string | null = null;              // "side:k" of the pawn a kid tapped
let ghost: { side: number; k: number; pos: Pos } | null = null; // a pawn mid-walk

const key = (side: number, k: number) => `${side}:${k}`;
const pct = (v: number) => `${(v * U).toFixed(3)}%`;
const homeCount = (s: GameState, side: number) => s.pawns[side].filter((c) => c === HOME).length;
const movesOf = (s: GameState): Move[] => (s.phase.k === 'move' || s.phase.k === 'split2' ? s.phase.moves : []);

function cardHtml(s: GameState) {
  const c = s.shown;
  if (c === null) return '<div class="rr-card back"><span>↺</span></div>';
  const what = c === 'R' ? 'Bump a rival back to Start' : c === 4 ? 'Move back 4' : c === 7 ? 'Move 7, or split it' : c === 10 ? 'Forward 10 or back 1'
    : c === 11 ? 'Forward 11 or swap' : `Forward ${c}`;
  return `<div class="rr-card ${c === 'R' ? 'rebound' : ''}"><b>${esc(cardName(c))}</b><small>${esc(what)}</small></div>`;
}

/** Where a move's marker goes: the landing square (or the rival pawn it takes). */
function targetXY(s: GameState, m: Move): [number, number] {
  if (m.tgt) { const [o, ok] = m.tgt; return pawnXY(o, ok, s.pawns[o][ok]); }
  const end = m.path[m.path.length - 1];
  return pawnXY(m.side, m.k, end);
}

function board(s: GameState, me: number | null) {
  const out: string[] = [];
  const zone = (x: number, y: number, w: number, h: number, cls: string, style = '', inner = '') =>
    `<div class="${cls}" style="left:${pct(x)};top:${pct(y)};width:${pct(w)};height:${pct(h)};${style}">${inner}</div>`;
  for (let t = 0; t < TRACK; t++) {
    const [x, y] = cellOf(t);
    out.push(zone(x, y, 1, 1, 'sq'));
  }
  for (const sl of SLIDES) {
    for (let t = sl.from; t <= sl.to; t++) {
      const [x, y] = cellOf(t);
      out.push(zone(x + 0.18, y + 0.18, 0.64, 0.64, `slide ${t === sl.from ? 'head' : t === sl.to ? 'tail' : ''}`, `--sc:${SIDE_HEX[sl.side]}`));
    }
  }
  const sides = s.players.map((p) => p.side);
  for (let side = 0; side < 4; side++) {
    const on = sides.includes(side);
    for (let i = 0; i < 5; i++) {
      const [x, y] = rotate(side, 2.5, 1.5 + i);
      out.push(zone(x - 0.5, y - 0.5, 1, 1, 'lane', `--sc:${SIDE_HEX[side]};--sl:${SIDE_LIGHT[side]}`));
    }
    const [sx, sy] = rotate(side, 4.9, 2.5);
    out.push(zone(sx - 1.25, sy - 1.25, 2.5, 2.5, `circle start ${on ? '' : 'off'}`, `--sc:${SIDE_HEX[side]};--sl:${SIDE_LIGHT[side]}`, '<span>Start</span>'));
    const [hx, hy] = rotate(side, 2.5, 7.4);
    out.push(zone(hx - 1.35, hy - 1.35, 2.7, 2.7, `circle home ${on ? '' : 'off'}`, `--sc:${SIDE_HEX[side]};--sl:${SIDE_LIGHT[side]}`, '<span>Home</span>'));
  }
  // The deck in the middle.
  out.push(`<div class="mid">${cardHtml(s)}<div class="deck">${s.deck.length} cards left</div></div>`);

  const moves = me !== null ? movesOf(s) : [];
  const movable = new Set(moves.map((m) => key(m.side, m.k)));
  for (const p of s.players) {
    s.pawns[p.side].forEach((c, k) => {
      const pos = ghost && ghost.side === p.side && ghost.k === k ? ghost.pos : c;
      const [x, y] = pawnXY(p.side, k, pos);
      const id = key(p.side, k);
      const cls = `pawn ${movable.has(id) ? 'can' : ''} ${picked === id ? 'sel' : ''} ${ghost && ghost.side === p.side && ghost.k === k ? 'walk' : ''}`;
      out.push(`<div class="${cls}" ${movable.has(id) ? `data-pawn="${id}"` : ''} style="left:${pct(x)};top:${pct(y)};--sc:${SIDE_HEX[p.side]}"><i></i></div>`);
    });
  }
  if (picked) {
    moves.forEach((m, i) => {
      if (key(m.side, m.k) !== picked) return;
      const [x, y] = targetXY(s, m);
      out.push(`<button class="target ${m.tgt ? 'hit' : ''}" data-move="${i}" style="left:${pct(x)};top:${pct(y)}">${esc(m.label)}</button>`);
    });
  }
  return `<div class="rr-board">${out.join('')}</div>`;
}

function moveText(s: GameState, m: Move) {
  const who = m.tgt ? s.players.find((p) => p.side === m.tgt![0])?.name ?? SIDE_NAMES[m.tgt[0]] : '';
  if (m.kind === 'exit') return 'Come out of Start';
  if (m.kind === 'rebound') return `Rebound! on ${who}`;
  if (m.kind === 'swap') return `Swap places with ${who}`;
  if (m.kind === 'split') return `Move ${m.split}, then the rest with another pawn`;
  return m.kind === 'back' ? `Back ${m.path.length}` : `Forward ${m.path.length}`;
}

function render(s: GameState, me: number | null) {
  const over = s.phase.k === 'over';
  const p = s.players[s.cur];
  const moves = me !== null ? movesOf(s) : [];
  const mine = moves.filter((m) => key(m.side, m.k) === picked);
  let msg: string;
  if (over) msg = `<b>${esc(s.phase.k === 'over' ? s.phase.reason : '')}</b>!`;
  else if (me === null) msg = `${esc(p.name)} is playing…`;
  else if (s.phase.k === 'draw') msg = `<b>${esc(p.name)}</b>, draw a card.`;
  else if (s.phase.k === 'split2') msg = `Now move <b>another pawn</b> the rest of the 7.`;
  else if (picked) msg = `Tap a glowing spot on the board, or a button below.`;
  else msg = `Tap one of your <b>glowing pawns</b>.`;
  const buttons = me === null || over ? ''
    : s.phase.k === 'draw' ? '<button class="bsg-btn" id="draw">Draw a card</button>'
    : mine.map((m) => `<button class="bsg-btn2" data-move="${moves.indexOf(m)}">${esc(moveText(s, m))}</button>`).join('')
      + (s.phase.k === 'move' && s.phase.canPass ? '<button class="bsg-btn2" id="pass">Don’t swap</button>' : '');
  document.body.innerHTML = `
    <div class="k-top"><div class="k-title">↺ Rebound Rush</div>${seatsBar(ctx.seats, over ? null : s.cur,
      (i) => `<span class="side" style="background:${SIDE_HEX[s.players[i].side]}"></span><b>${homeCount(s, s.players[i].side)}/${s.rules.pawns}</b>`)}</div>
    <div class="k-main">
      <div class="k-stage">${board(s, me)}</div>
      <div class="k-side">
        <div class="k-msg">${msg}</div>
        <div class="k-actions">${buttons}</div>
        <div class="k-log">${s.log.slice(-6).map((l) => `<div>${esc(l.text)}</div>`).join('')}</div>
      </div>
    </div>`;
  if (me === null || over) return;
  $('#draw')?.addEventListener('click', () => act(me, { t: 'draw' }));
  $('.mid')?.addEventListener('click', () => { if (s.phase.k === 'draw') void act(me, { t: 'draw' }); });
  $('#pass')?.addEventListener('click', () => act(me, { t: 'pass' }));
  document.querySelectorAll<HTMLElement>('[data-pawn]').forEach((b) => b.addEventListener('click', () => { picked = b.dataset.pawn!; render(s, me); }));
  document.querySelectorAll<HTMLElement>('[data-move]').forEach((b) => b.addEventListener('click', () => act(me, { t: 'move', i: Number(b.dataset.move) })));
}

/** If only one pawn can move, pick it for the kid. */
function autoPick(s: GameState) {
  const ids = [...new Set(movesOf(s).map((m) => key(m.side, m.k)))];
  picked = ids.length === 1 ? ids[0] : null;
}

/** Apply one action, walking the pawn square by square so everyone can follow it. */
async function step(seat: number, a: Action): Promise<boolean> {
  const s = ctx.state;
  if (a.t === 'move') {
    const m = movesOf(s)[a.i];
    if (!m) return false;
    picked = null;
    if (m.kind !== 'swap' && m.kind !== 'rebound') {
      for (const pos of m.path) {
        ghost = { side: m.side, k: m.k, pos };
        render(s, null);
        await sleep(m.path.length > 6 ? 110 : 170);
      }
      ghost = null;
    }
  }
  const r = apply(s, seat, a);
  if (!r.ok) { picked = null; return false; }
  render(s, null);
  await sleep(a.t === 'draw' ? 650 : 450);
  if (s.last && a.t === 'move' && s.last.slid) await sleep(350);
  return true;
}

async function act(seat: number, a: Action) {
  if (ctx.busy) return;
  ctx.busy = true;
  const before = ctx.state.turns;
  await step(seat, a);
  ctx.busy = false;
  const s = ctx.state;
  if (s.phase.k === 'over' || s.turns !== before) { picked = null; await ctx.done(); return; }
  ctx.save();
  autoPick(s);
  render(s, seat);
}

const game: Game<GameState> = {
  ready: (c) => { ctx = c; },
  create(m) {
    const mode: ModeId = m.options.mode === 'classic' ? 'classic' : 'modern';
    const rules = { ...MODES[mode].defaults, looseHome: m.options.easyHome === true };
    return createGame({ rules, ladder: null, players: m.seats.map((x) => ({ id: `seat${x.seat}`, name: x.name, bot: x.bot, level: LEVEL[x.level ?? 'normal'] ?? 1 })) });
  },
  turn: (s) => (s.phase.k === 'over' ? null : s.cur),
  result(s) {
    const places = s.players.map((_, i) => s.final!.find((f) => f.seat === i)!.place);
    return {
      places,
      stats: s.players.map((p) => ({ home: homeCount(s, p.side), bumps: p.stats.bumps, slides: p.stats.slides, rebounds: p.stats.rebounds })),
      endReason: s.phase.k === 'over' ? s.phase.reason : '',
      rounds: s.round,
    };
  },
  status: (s) => `${s.players[s.cur].name}’s turn · ${Math.max(...s.players.map((p) => homeCount(s, p.side)))} of ${s.rules.pawns} pawns Home`,
  render(s, me) {
    if (me !== null) autoPick(s);
    render(s, me);
  },
  async bot(s, seat) {
    const level = s.players[seat].level;
    const before = s.turns;
    for (let guard = 0; guard < 6 && s.turns === before && s.phase.k !== 'over'; guard++) {
      const a = botAction(s, level, seat);
      if (!a) break;
      if (a.t === 'move') { // show where it's going first
        const m = movesOf(s)[a.i];
        if (m) { picked = key(m.side, m.k); render(s, null); await sleep(450); }
      }
      if (!(await step(seat, a))) break;
    }
    picked = null;
    await sleep(300);
  },
  coverNote(s, seat) {
    const l = [...s.log].reverse().find((x) => x.seat >= 0);
    return l ? `${l.text} Pass the screen to ${s.players[seat].name}.` : undefined;
  },
};

void run(game);
