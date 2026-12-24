import type { Room } from 'colyseus.js';
import { BOT_LEVELS, HOME, MODES, START, cardName, legalMoves, type Card, type GameView, type Move } from '@rr/rules';
import { Board, SIDE, type PawnLook, type PawnState } from './board.js';
import { cardHtml, cardText } from './cards.js';
import { gameLook, onLooksChange, pawn, shade, tableTheme, wantLooks } from './cosmetics.js';
import { forget, net, remember, type ChatLine, type TableInfo } from './net.js';
import { app } from './state.js';
import { $, $$, ask, closeModal, esc, toast } from './ui.js';
import { voice } from './voice.js';
import { AvDock } from './av-dock.js';
import { bridge } from './launcher-bridge.js';
import { turnAlerts } from './launcher-turn.js';
import { rankDelta, rankTag } from './rank-badge.js';

let room: Room | null = null;
let T: TableInfo | null = null;
let board: Board | null = null;
let chat: ChatLine[] = [];
let ratings: any = null;
let result: any = null;
let resultShown = '';
let voiceTried = '';
let lastLogAt = 0;
let faced = -1;

/** Local UI state: the pawn the player picked, never sent until they tap where it goes. */
const ui = { pawn: null as string | null, shownKey: '', guideMode: '' };

const V = () => T?.view ?? null;
const you = () => (T?.you ?? null) as number | null;
const myTurn = () => { const v = V(); return !!v && !!v.you?.canAct && T?.status === 'playing' && v.cur === you(); };
/** Replace an element's HTML only when it changed, so a tap in progress isn't lost to a re-render. */
function put(sel: string, html: string) { const el = $(sel); if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } }
const key = (side: number, k: number) => `${side}-${k}`;
const sideName = (v: GameView, side: number) => { const p = v.players.find(x => x.side === side); return p ? (v.players.indexOf(p) === you() ? 'You' : p.name) : SIDE[side].n; };
/** Enough of a game state to ask the rules engine which hand cards can move. */
const pseudo = (v: GameView) => ({ rules: v.rules, pawns: v.pawns, players: v.players.map(p => ({ side: p.side })) }) as any;

export const currentRoom = () => room;
export const inTable = () => !!room;

/* ------------------------------------------------------------------ joining */

export async function enter(r: Room) {
  if (room && room !== r) await leave(false);
  room = r; T = null; chat = []; ratings = null; result = null; resultShown = ''; voiceTried = ''; lastLogAt = 0; faced = -1;
  ui.pawn = null; ui.shownKey = '';
  remember(r);
  r.onMessage('table', (t: TableInfo) => { T = t; render(); });
  r.onMessage('chat', (l: ChatLine) => { chat.push(l); chat = chat.slice(-200); renderChat(); });
  r.onMessage('chatHistory', (ls: ChatLine[]) => { chat = ls; renderChat(); });
  r.onMessage('error', (m: string) => toast(m));
  r.onMessage('notice', (m: string) => toast(m));
  r.onMessage('result', (res: any) => { result = res; showResult(); });
  r.onMessage('ratings', (rr: any) => { ratings = rr; if (resultShown) showResult(true); });
  r.onMessage('pong', () => {});
  r.onLeave(code => {
    if (room !== r) return;
    room = null; T = null; forget(); bridge.setTable(null); void voice.leave();
    if (code === 4001) toast('The host removed you from the table.');
    else if (code > 1000) toast('Disconnected from the table.');
    renderEmpty();
  });
  location.hash = 'play';
}

export async function leave(goLobby = true) {
  turnAlerts.report(null);
  const r = room;
  room = null; T = null; forget(); bridge.setTable(null);
  await voice.leave();
  closeModal();
  if (r) await r.leave(true).catch(() => {});
  renderEmpty();
  if (goLobby) location.hash = 'lobby';
}

export async function tryResume() {
  const r = await net.resume();
  if (r) await enter(r);
  return !!r;
}

function renderEmpty() {
  turnAlerts.report(null);
  $('#empty').hidden = false; $('#waiting').hidden = true; $('#game').classList.add('idle');
  document.body.classList.remove('talk');
}

/* ------------------------------------------------------------------ voice */

/** The table's voice key while this player is seated at a game in progress. */
const voiceSeat = () => (T && !T.spectator && T.you !== null && T.status === 'playing' ? `table:${T.roomId}` : null);
let dock: AvDock | null = null;

async function syncVoice() {
  if (!T || T.spectator || T.you === null) { if (voice.key.startsWith('table:')) await voice.leave(); renderMic(); return; }
  const k = `table:${T.roomId}`;
  if (T.status === 'playing' && voice.key !== k && voiceTried !== k) {
    voiceTried = k; // one attempt per table, so a server without voice isn't asked on every move
    await dock?.connect(false); // the MIC and CAM buttons try again
  }
  renderMic();
}

function renderMic() { dock?.render(); }

/* ------------------------------------------------------------------ render */

function burst(text: string) {
  const b = $('#burst');
  b.textContent = text;
  b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
}

function render() {
  if (!T) return;
  $('#empty').hidden = true;
  $('#game').classList.remove('idle');
  renderWaiting();
  void syncVoice();
  const v = T.view;
  if (!v) return;
  if (!board) {
    board = new Board($('#boardHost'), onPawn, onMarker, burst);
    board.set3d(localStorage.getItem('rr-3d') !== '0');
    board.afterAnim = () => renderPlay();
    viewLabel();
  }
  const mySide = you() !== null ? v.players[you()!].side : 0;
  if (faced !== mySide) { faced = mySide; board.face(mySide); }
  board.letters = !!app.settings.game.colorHelp;
  board.setLooks(pawnLooks(v));
  board.update(v.pawns, v.last);
  $('#game').classList.toggle('spectate', !!T.spectator);
  renderPlayers(v);
  renderPlay();
  renderLog(v);
  renderGuide(v);
  if (v.phase.k === 'over' && result) showResult();
}

function viewLabel() {
  const b = document.getElementById('viewBtn');
  if (!b || !board) return;
  b.textContent = board.is3d ? '2D' : '3D';
  b.setAttribute('aria-label', board.is3d ? 'Switch to the flat board' : 'Switch to the 3D board');
}

function renderPlayers(v: GameView) {
  $('#players').style.setProperty('--n', String(v.players.length));
  const teams = MODES[v.rules.mode].teams, strat = !!MODES[v.rules.mode].hand;
  put('#players', v.players.map((p, i) => {
    const S = SIDE[p.side], seat = T!.seats[i];
    const dots = v.pawns[p.side].map(c => `<i class="${c === HOME ? 'home' : c === START ? '' : 'out'}"></i>`).join('');
    const who = i === you() ? 'You' : esc(p.name);
    const sub = [p.bot ? `${BOT_LEVELS[p.level] ?? ''} bot` : S.n, teams ? `Team ${p.team ? 'B' : 'A'}` : '', strat ? `${p.stats.bumps} bumps` : ''].filter(Boolean).join(' · ');
    return `<div class="pl${i === v.cur && v.phase.k !== 'over' ? ' cur' : ''}${seat && !seat.connected && !seat.bot ? ' off' : ''}" style="--pc:${S.c}"><span class="bar"></span><div class="pn"><b>${rankTag(p.bot ? null : p.id)}${who}</b><small>${sub}</small><div class="dots" aria-label="${p.home} of ${v.pawns[p.side].length} pawns Home">${dots}</div></div></div>`;
  }).join(''));
}

/** The pawns this turn's moves can use, and the moves for the picked pawn. */
function moveInfo(v: GameView) {
  const ph = v.phase;
  const moves: Move[] = myTurn() && (ph.k === 'move' || ph.k === 'split2') ? ph.moves : [];
  const movable = new Set(moves.map(m => key(m.side, m.k)));
  if (ui.pawn && !movable.has(ui.pawn)) ui.pawn = null;
  if (!ui.pawn && movable.size === 1) ui.pawn = [...movable][0];
  const mine = moves.map((m, i) => ({ m, i })).filter(x => key(x.m.side, x.m.k) === ui.pawn);
  return { moves, movable, mine };
}

function renderPlay() {
  const v = V();
  if (!v || !T || !board) return;
  const M = MODES[v.rules.mode], ph = v.phase, mine = myTurn(), cur = v.players[v.cur];
  const curName = v.cur === you() ? 'You' : cur?.name ?? '';
  // Turn pill.
  $('#turnPill').textContent = ph.k === 'over' ? 'Game over' : mine ? 'Your turn' : cur?.name ?? '';
  $('#turnPill').style.background = ph.k === 'over' ? '' : SIDE[cur?.side ?? 0].c;
  $('#turnPill').style.color = ph.k === 'over' ? '' : '#fff';
  turnAlerts.report(T.status === 'playing' && ph.k !== 'over' && cur ? { key: v.cur, isMe: v.cur === you() && !T.spectator, name: cur.name } : null);
  // Deck.
  const deck = $<HTMLButtonElement>('#deck');
  $('#deckN').textContent = v.deck ? `${v.deck} LEFT` : 'RESHUFFLE';
  deck.disabled = !(mine && ph.k === 'draw');
  deck.classList.toggle('go', mine && ph.k === 'draw' && !board.animating);
  // Face-up card: the card being played, else the last one.
  const card: Card | null = ph.k === 'move' ? ph.card : ph.k === 'split2' ? 7 : v.shown;
  const sk = `${v.deck}:${v.discard}:${card}:${ph.k}`;
  const flip = sk !== ui.shownKey && card !== null && ui.shownKey !== '';
  if (sk !== ui.shownKey) { ui.shownKey = sk; $('#shown').innerHTML = card !== null ? cardHtml(card, v.rules.mode, { flip }) : `<div class="empty">${ph.k === 'move' && !M.hand ? '' : M.hand ? 'Played cards show here' : 'Draw to start'}</div>`; }
  // Pawns and markers.
  const { moves, movable, mine: here } = moveInfo(v);
  const states = new Map<string, PawnState>();
  movable.forEach(k => states.set(k, { movable: true, selected: k === ui.pawn, target: false }));
  here.forEach(({ m }) => { if (m.tgt) states.set(key(...m.tgt), { movable: false, selected: false, target: true }); });
  board.marks(states);
  board.markers(board.animating ? [] : here);
  // Header, tip and buttons.
  let head = '', tip = '', acts = '';
  if (ph.k === 'over') { head = 'GAME OVER'; tip = esc(ph.reason) + '.'; acts = '<button data-act="results">Results</button>'; }
  else if (!mine) {
    head = T.spectator ? 'WATCHING' : 'WAITING';
    tip = ph.k === 'move' && ph.card !== null ? `${esc(curName)} played ${cardName(ph.card)}.` : ph.k === 'split2' ? `${esc(curName)} is splitting a 7.` : `${esc(curName)} is ${M.hand ? 'picking a card' : 'drawing'}…`;
  } else if (ph.k === 'draw') { head = 'YOUR TURN'; tip = 'Tap the deck to draw a card.'; }
  else if (ph.k === 'pick') {
    head = 'YOUR TURN';
    const any = v.you!.hand.some(c => legalMoves(pseudo(v), you()!, c).length);
    tip = any ? 'Pick a card from your hand to play.' : 'No card can move. Tap a card to throw it away.';
  } else if (ph.k === 'move' || ph.k === 'split2') {
    head = ph.k === 'split2' ? 'SPLIT 7' : `PLAY ${cardName(ph.card!).toUpperCase()}`;
    const rest = ph.k === 'split2' ? (ph.moves[0]?.label ?? '').replace('+', '') : '';
    tip = ph.k === 'split2' ? `Now move another pawn the other ${rest}.` : ui.pawn ? (here.some(x => x.m.tgt) ? 'Tap a glowing rival pawn or a marker.' : 'Tap a marker to move there.') : 'Tap a glowing pawn to move it.';
    if (ph.k === 'move' && ph.card === 7 && ui.pawn) tip = 'Tap +7 to move it all, or a smaller number to split.';
    if (ph.k === 'move' && ph.canPass) acts += '<button data-act="pass">Don’t swap</button>';
    if (ui.pawn && movable.size > 1) acts += '<button data-act="unpick">Pick another pawn</button>';
    if (M.hand && ph.k === 'move' && ph.h !== null) tip += ' Or tap another card.';
  }
  $('#head').textContent = head;
  $('#head').classList.toggle('go', mine);
  put('#tip', tip);
  put('#actions', acts);
  // Strategy hand.
  const h = $('#hand');
  h.hidden = !M.hand || !v.you;
  if (M.hand && v.you) {
    const live = mine && (ph.k === 'pick' || (ph.k === 'move' && ph.h !== null));
    const ok = v.you.hand.map(c => legalMoves(pseudo(v), you()!, c).length > 0);
    const sel = ph.k === 'move' || ph.k === 'split2' ? ph.h : null;
    put('#hand', v.you.hand.map((c, i) => `<button data-h="${i}" class="${i === sel ? 'on' : ''}${live && !ok[i] && ok.some(Boolean) ? ' dead' : ''}" ${live ? '' : 'disabled'} aria-label="${cardName(c)}: ${esc(cardText(c, v.rules.mode))}">${cardHtml(c, v.rules.mode, { small: true })}</button>`).join(''));
  }
  // Last few moves (phone).
  put('#mini', v.log.slice(-3).map(l => { const p = v.players[l.seat]; return `<div><i style="background:${p ? SIDE[p.side].c : '#999'}"></i>${esc(l.text)}</div>`; }).join(''));
  void moves;
}

function renderGuide(v: GameView) {
  if (ui.guideMode === v.rules.mode) return;
  ui.guideMode = v.rules.mode;
  const cards: Card[] = [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 'R'];
  $('#guide').innerHTML = `<p class="lbl" style="grid-column:1/-1;margin:0">CARD GUIDE · ${esc(MODES[v.rules.mode].label.toUpperCase())}</p>` +
    cards.map(c => `<div><b${c === 'R' ? ' class="rb"' : ''}>${c === 'R' ? 'R!' : c}</b><span>${esc(cardText(c, v.rules.mode))}</span></div>`).join('');
}

function renderLog(v: GameView) {
  const last = v.log[v.log.length - 1]?.at ?? 0;
  if (last === lastLogAt && $('#log').childElementCount) return;
  lastLogAt = last;
  $('#log').innerHTML = v.log.map(l => `<div${l.seat < 0 ? ' class="sys"' : ''}>${esc(l.text)}</div>`).join('');
  $('#log').scrollTop = 1e6;
}

function renderChat() {
  const f = $('#gchat');
  f.innerHTML = chat.map(m => m.sys ? `<div class="sys">${esc(m.text)}</div>` : voice.blocked.has(m.id) ? '<div class="sys">Message from a blocked player hidden.</div>' : `<div><b>${esc(m.name)}${m.spectator ? ' (watching)' : ''}</b> ${esc(m.text)}</div>`).join('');
  f.scrollTop = f.scrollHeight;
}

/** Tell the launcher which table you sit at, so friends you invite land here and show up in the waiting room. */
function reportTable() {
  const t = T;
  if (!t || t.spectator || t.you === null) { bridge.setTable(null); return; }
  const people = t.seats.filter(s => !s.bot).length;
  bridge.setTable({ id: t.roomId, name: t.settings.name, status: t.status === 'waiting' ? 'waiting' : 'playing', openSeats: Math.max(0, t.settings.players - people) });
}

function renderWaiting() {
  const t = T!;
  reportTable();
  const w = $('#waiting');
  w.hidden = t.status !== 'waiting';
  if (w.hidden) return;
  const invited = bridge.invited(t.roomId, t.seats.map(s => s.id)).filter(i => i.status !== 'declined').length;
  const host = t.seats[t.you ?? -1]?.host;
  $('#wTitle').textContent = `${t.settings.name}: waiting for players`;
  const sides = t.settings.players === 2 ? [0, 2] : t.settings.players === 3 ? [0, 1, 2] : [0, 1, 2, 3];
  put('#wSeats', t.seats.map((s, i) => `<div class="seatrow" style="--pc:${SIDE[sides[i]]?.c}"><span class="lb-who"><span class="dot ${s.connected ? '' : 'off'}"></span>${s.bot ? '' : bridge.avatarImg(s.id, s.name) + rankTag(s.id)}${esc(s.name)}${s.bot ? ` <span class="note">${s.level} bot</span>` : ''}${s.host ? ' <span class="tag">host</span>' : ''}</span>${host && s.bot ? `<button class="pm" data-rm="${i}">Remove</button>` : ''}</div>`).join('') +
    bridge.invitedHtml(t.roomId, t.seats.map(s => s.id)) +
    Array.from({ length: Math.max(0, t.settings.players - t.seats.length - invited) }, () => '<div class="seatrow note">Empty seat: a bot fills it at the start</div>').join(''));
  $('#wRules').innerHTML = t.summary.slice(0, 5).map(x => `<li>${esc(x)}</li>`).join('');
  $('#wHost').hidden = !host;
  put('#wInvite', t.spectator ? '' : bridge.inviteButtonHtml('Invite friends'));
  $('#wNote').textContent = host ? 'Family members can join from the lobby. Start now and bots fill the empty seats.' : t.spectator ? 'You will watch once the host starts.' : 'Waiting for the host to start the game.';
  const lad = t.ladder ? MODES[t.ladder as keyof typeof MODES]?.label : null;
  $('#wRank').textContent = lad ? `Ranked on the ${lad} ladder. Ranks move when two or more people play.` : 'Casual game: ranks do not change.';
}

/* ------------------------------------------------------------------ results */

function showResult(update = false) {
  const v = V();
  if (!result || !T || !v?.final) return;
  if (resultShown === result.matchId && !update) return;
  resultShown = result.matchId;
  const strat = !!MODES[v.rules.mode].hand, teams = MODES[v.rules.mode].teams;
  const order = [...v.final].sort((a, b) => a.place - b.place || a.seat - b.seat);
  const mine = order.find(f => f.seat === T!.you);
  const delta = (seat: number) => { const pid = result.seats.find((s: any) => s.seat === seat)?.playerId; const r = ratings?.ratings?.find((x: any) => x.playerId === pid); return rankDelta(r); };
  const ord = ['', '1st', '2nd', '3rd', '4th'];
  const title = T.spectator ? `${esc(v.players[order[0].seat].name)} wins` : mine?.place === 1 ? (teams ? 'Your team wins!' : 'You win!') : `You finished ${ord[mine?.place ?? 0] ?? ''}`;
  const note = T.spectator ? 'You watched as a spectator, so your record does not change.' : result.ranked ? (!ratings ? 'Sending the result to your launcher…' : ratings.ratings?.length ? 'Ranks updated by your launcher.' : (result.seats.filter((x: any) => !x.bot).length < 2 ? 'Saved as a win or loss. Ranks only move when two or more people play.' : 'Saved by your launcher.')) : 'Casual game: wins and losses count, ranks do not change.';
  const head = `<tr><th>Player</th><th class="num">Home</th><th class="num">Bumps</th>${strat ? '<th class="num">Bonus</th><th class="num">Points</th>' : ''}${result.ranked ? '<th class="num">Rank</th>' : ''}</tr>`;
  const rows = order.map(f => {
    const p = v.players[f.seat], d = delta(f.seat);
    const rate = result.ranked ? `<td class="num ${d === null ? '' : d >= 0 ? 'pos' : 'neg'}">${d === null ? '' : (d >= 0 ? '+' : '') + d}</td>` : '';
    return `<tr class="${f.seat === T!.you ? 'me' : ''}"><td><span class="sw" style="background:${SIDE[p.side].c}"></span>${f.place}. ${rankTag(p.bot ? null : p.id)}${esc(f.seat === T!.you ? 'You' : p.name)}${p.bot ? ' <span class="note">bot</span>' : ''}${teams ? ` <span class="note">Team ${p.team ? 'B' : 'A'}</span>` : ''}</td><td class="num">${f.home}</td><td class="num">${f.bumps}</td>${strat ? `<td class="num">${f.bonus ? '+' + f.bonus : '–'}</td><td class="num"><b>${f.total}</b></td>` : ''}${rate}</tr>`;
  }).join('');
  const host = T.seats[T.you ?? -1]?.host;
  void ask(title, `<p>${esc((v.phase as any).reason ?? result.endReason)}.</p><div class="scroll"><table class="res">${head}${rows}</table></div><p class="note">${note}</p>
    <div class="row">${host ? '<button class="pri" data-v="again">Rematch</button>' : ''}<button data-v="ranks">See rankings</button><button data-v="lobby">Back to lobby</button><button data-v="stay">Look at the board</button></div>`)
    .then(r => { if (r === 'again') room?.send('rematch'); else if (r === 'ranks') location.hash = 'ranks'; else if (r === 'lobby') void leave(); });
}

/* ------------------------------------------------------------------ input */

function act(a: object) { room?.send('act', a); }

function onPawn(side: number, k: number) {
  const v = V();
  if (!v || !myTurn() || board?.animating) return;
  const { movable, mine } = moveInfo(v);
  const kk = key(side, k);
  // A rival pawn a Rebound or swap can take.
  const hit = mine.filter(x => x.m.tgt && x.m.tgt[0] === side && x.m.tgt[1] === k);
  if (hit.length === 1) { ui.pawn = null; act({ t: 'move', i: hit[0].i }); return; }
  if (movable.has(kk)) { ui.pawn = ui.pawn === kk ? (movable.size === 1 ? kk : null) : kk; renderPlay(); return; }
  // Any pawn in Start stands for the one the move uses.
  if (v.pawns[side][k] === START) {
    const alt = [...movable].find(x => { const [s, i] = x.split('-').map(Number); return s === side && v.pawns[s][i] === START; });
    if (alt) { ui.pawn = alt; renderPlay(); return; }
  }
  if (movable.size) toast('That pawn can’t move with this card.');
}

function onMarker(i: number) {
  if (!myTurn() || board?.animating) return;
  ui.pawn = null;
  act({ t: 'move', i });
}

function onHand(h: number) {
  const v = V();
  if (!v?.you || !myTurn()) return;
  const ok = v.you.hand.map(c => legalMoves(pseudo(v), you()!, c).length > 0);
  ui.pawn = null;
  if (ok.some(Boolean)) {
    if (!ok[h]) { toast(`${cardName(v.you.hand[h])} can’t move any pawn right now.`); return; }
    act({ t: 'select', h });
  } else act({ t: 'discard', h });
}

export function initTable() {
  dock = new AvDock({
    game: 'sorry', strip: true, toast,
    seat: voiceSeat,
    join: async () => { const k = voiceSeat(); if (k) await voice.join(k, { mic: false, cam: true }); },
    corner: 'tl', landCorner: 'tr', foldOnPhone: true, offset: { x: 0, y: 110, px: 0, py: 108, lx: 230, ly: 4 },
  });
  bridge.onChange(() => { if (T && T.status === 'waiting') renderWaiting(); });
  $('#deck').addEventListener('click', () => { if (myTurn() && V()?.phase.k === 'draw') act({ t: 'draw' }); });
  $('#hand').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-h]'); if (b && !b.disabled) onHand(+b.dataset.h!); });
  $('#actions').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
    if (!b || b.disabled) return;
    const a = b.dataset.act!;
    if (a === 'unpick') { ui.pawn = null; renderPlay(); }
    else if (a === 'results') { resultShown = ''; showResult(); }
    else act({ t: a });
  });
  $('#viewBtn').addEventListener('click', () => { if (!board) return; board.set3d(!board.is3d); localStorage.setItem('rr-3d', board.is3d ? '1' : '0'); viewLabel(); });
  $('#spinBtn').addEventListener('click', () => board?.spin());
  $('#chatBtn').addEventListener('click', () => document.body.classList.toggle('talk'));
  $('#talkClose').addEventListener('click', () => document.body.classList.remove('talk'));
  $('#gsay').addEventListener('submit', e => { e.preventDefault(); const i = $<HTMLInputElement>('#gmsg'); if (i.value.trim()) room?.send('chat', { text: i.value }); i.value = ''; });
  $('#gemo').addEventListener('click', e => { const b = e.target as HTMLElement; if (b.tagName === 'BUTTON') room?.send('chat', { text: b.textContent }); });
  $('#talkTabs').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-t]'); if (!b) return;
    $$('#talkTabs button').forEach(x => x.classList.toggle('on', x === b));
    $('#chatPane').hidden = b.dataset.t !== 'chat'; $('#logPane').hidden = b.dataset.t !== 'log';
  });
  $('#leaveBtn').addEventListener('click', async () => {
    if (T?.status === 'playing' && !T.spectator && (await ask('Leave the game?', '<p>An Easy bot finishes the game for you. In a ranked game this counts as your result.</p><div class="row"><button class="pri" data-v="go">Leave</button><button data-v="x">Stay</button></div>')) !== 'go') return;
    void leave();
  });
  $('#wLeave').addEventListener('click', () => void leave());
  $('#wStart').addEventListener('click', () => room?.send('start'));
  $('#wBot').addEventListener('click', () => room?.send('addBot', {}));
  $('#wSeats').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rm]'); if (b) room?.send('removeSeat', { seat: +b.dataset.rm! }); });
  document.addEventListener('keydown', e => {
    if (!$('#play').classList.contains('on') || (e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === ' ' && myTurn() && V()?.phase.k === 'draw') { e.preventDefault(); act({ t: 'draw' }); }
    if (e.key === 'Escape') { ui.pawn = null; renderPlay(); }
  });
  voice.onChange(renderMic);
  renderEmpty();
}

// ---- Locker looks: each racer's Rebound Rush pawn shape and pawn finish, and the host's table theme.
function pawnLooks(v: GameView): (PawnLook | null)[] {
  const out: (PawnLook | null)[] = [null, null, null, null];
  if (!T) return out;
  wantLooks(T.seats.filter(s => s && !s.bot).map(s => s.id));
  tableTheme(T.seats.find(s => s && s.host && !s.bot)?.id, (t, felt) => `#stage { background: radial-gradient(ellipse at 50% 35%, ${shade(felt, 0.12)} 0%, ${shade(felt, -0.3)} 50%, ${shade(t.room, -0.6)} 100%); }`);
  v.players.forEach((p, i) => {
    const seat = T!.seats[i];
    if (!seat || seat.bot) return;
    const g = gameLook(seat.id), pw = pawn(seat.id);
    if (!g && !pw) return;
    out[p.side] = { shape: g ? String(g.a[2]) : undefined, accent: g ? String(g.a[1]) : pw?.trim, trim: pw?.trim ?? (g ? String(g.a[1]) : undefined) };
  });
  return out;
}
onLooksChange(() => { const v = T?.view; if (v && board) board.setLooks(pawnLooks(v)); });
