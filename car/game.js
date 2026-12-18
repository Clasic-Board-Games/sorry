// Built by car/build.mjs from car/src (npm run build:car). Do not edit.
"use strict";
(() => {
  // packages/rules/src/types.ts
  var START = -1;
  var HOME = 200;
  var SAFE = 100;

  // packages/rules/src/board.ts
  var TRACK = 60;
  var SIDE_NAMES = ["Red", "Blue", "Yellow", "Green"];
  var exitSquare = (side) => side * 15 + 4;
  var entrySquare = (side) => side * 15 + 2;
  var SLIDES = [0, 1, 2, 3].flatMap((s) => [{ side: s, from: s * 15 + 1, to: s * 15 + 4 }, { side: s, from: s * 15 + 9, to: s * 15 + 13 }]);
  var SLIDE_AT = Object.fromEntries(SLIDES.map((s) => [s.from, s]));
  function stepFwd(side, p) {
    if (p === START || p === HOME) return null;
    if (p >= SAFE) return p === SAFE + 4 ? HOME : p + 1;
    return p === entrySquare(side) ? SAFE : (p + 1) % TRACK;
  }
  function stepBack(side, p) {
    if (p === START || p === HOME) return null;
    if (p === SAFE) return entrySquare(side);
    if (p > SAFE) return p - 1;
    return (p + TRACK - 1) % TRACK;
  }
  function walk(side, p, n, dir, loose = false) {
    const out = [];
    let x = p;
    for (let i = 0; i < n; i++) {
      const nx = dir > 0 ? stepFwd(side, x) : stepBack(side, x);
      if (nx === null) {
        if (loose && dir > 0 && x === HOME && out.length) return out;
        return null;
      }
      x = nx;
      out.push(x);
    }
    return out;
  }
  function remaining(side, p) {
    if (p === START) return 66;
    if (p === HOME) return 0;
    if (p >= SAFE) return 5 - (p - SAFE);
    return (entrySquare(side) - p + TRACK) % TRACK + 6;
  }
  function cellOf(t) {
    return t < 15 ? [t, 0] : t < 30 ? [15, t - 15] : t < 45 ? [15 - (t - 30), 15] : [0, 15 - (t - 45)];
  }
  function rotate(s, x, y) {
    for (let i = 0; i < s; i++) {
      const nx = 16 - y;
      y = x;
      x = nx;
    }
    return [x, y];
  }
  var OFF = [[-0.5, -0.45], [0.5, -0.45], [-0.5, 0.5], [0.5, 0.5]];
  function pawnXY(side, k, p) {
    if (p === START) {
      const [x2, y2] = rotate(side, 4.9, 2.5);
      return [x2 + OFF[k][0], y2 + OFF[k][1]];
    }
    if (p === HOME) {
      const [x2, y2] = rotate(side, 2.5, 7.4);
      return [x2 + OFF[k][0] * 0.9, y2 + OFF[k][1] * 0.9];
    }
    if (p >= SAFE) return rotate(side, 2.5, 1.5 + (p - SAFE));
    const [x, y] = cellOf(p);
    return [x + 0.5, y + 0.5];
  }

  // packages/rules/src/modes.ts
  var MODES = {
    modern: {
      id: "modern",
      label: "Modern",
      blurb: "Today’s rules: 3 pawns, any forward card leaves Start, Rebound can move 4.",
      ages: "6+",
      minutes: "20–30",
      minPlayers: 2,
      maxPlayers: 4,
      startAny: true,
      reboundFour: true,
      drawAgain: false,
      hand: 0,
      teams: false,
      defaults: { mode: "modern", pawns: 3, looseHome: false }
    },
    classic: {
      id: "classic",
      label: "Classic",
      blurb: "The original: 4 pawns, only a 1 or 2 leaves Start, and a 2 draws again.",
      ages: "6+",
      minutes: "30–45",
      minPlayers: 2,
      maxPlayers: 4,
      startAny: false,
      reboundFour: false,
      drawAgain: true,
      hand: 0,
      teams: false,
      defaults: { mode: "classic", pawns: 4, looseHome: false }
    },
    partners: {
      id: "partners",
      label: "Partners",
      blurb: "Two teams of two, partners sit across. Move your own or your partner’s pawns.",
      ages: "8+",
      minutes: "30–45",
      minPlayers: 4,
      maxPlayers: 4,
      startAny: false,
      reboundFour: false,
      drawAgain: true,
      hand: 0,
      teams: true,
      defaults: { mode: "partners", pawns: 4, looseHome: false }
    },
    strategy: {
      id: "strategy",
      label: "Strategy",
      blurb: "Hold a hand of 5 and pick your card each turn. Score points for pawns home and bumps.",
      ages: "10+",
      minutes: "30–45",
      minPlayers: 2,
      maxPlayers: 4,
      startAny: false,
      reboundFour: false,
      drawAgain: true,
      hand: 5,
      teams: false,
      defaults: { mode: "strategy", pawns: 4, looseHome: false }
    }
  };
  var PRESETS = Object.fromEntries(
    Object.values(MODES).map((m) => [m.id, { label: m.label, desc: m.blurb, rules: m.defaults }])
  );

  // packages/rules/src/engine.ts
  var DECK = [1, 1, 1, 1, 1, ...[2, 3, 4, 5, 7, 8, 10, 11, 12, "R"].flatMap((c) => [c, c, c, c])];
  var DECK_SIZE = DECK.length;
  var cardName = (c) => c === "R" ? "Rebound!" : String(c);
  function rand(s) {
    let t = s.rng = s.rng + 1831565813 | 0;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  function shuffle(s, a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand(s) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  var sidesForCount = (n) => n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3];
  var isTeams = (s) => MODES[s.rules.mode].teams;
  var teamOf = (s, seat) => isTeams(s) ? seat % 2 : seat;
  function sidesOf(s, seat) {
    const own = s.players[seat].side;
    return isTeams(s) ? [own, s.players[(seat + 2) % 4].side] : [own];
  }
  function rivalSides(s, seat) {
    const mine = sidesOf(s, seat);
    return s.players.map((p) => p.side).filter((x) => !mine.includes(x));
  }
  var say = (s, seat, text, at = Date.now()) => {
    s.log.push({ at, seat, text });
    if (s.log.length > 80) s.log.shift();
  };
  var nameOf = (s, side) => s.players.find((p) => p.side === side)?.name ?? SIDE_NAMES[side];
  function createGame(o) {
    const n = o.players.length;
    const sides = sidesForCount(n);
    const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
    const s = {
      rules: o.rules,
      ladder: o.ladder,
      players: o.players.map((p, i) => ({ ...p, side: sides[i], hand: [], stats: { bumps: 0, bumped: 0, slides: 0, rebounds: 0, swaps: 0, turns: 0 } })),
      pawns: [0, 1, 2, 3].map((side) => sides.includes(side) ? Array(o.rules.pawns).fill(START) : []),
      deck: [],
      discard: [],
      cur: 0,
      phase: { k: "draw" },
      shown: null,
      round: 1,
      turns: 0,
      seed,
      rng: seed,
      log: [],
      last: null,
      seq: 0,
      winner: null,
      final: null,
      startedAt: o.now ?? Date.now(),
      endedAt: null
    };
    s.deck = shuffle(s, DECK.slice());
    const M = MODES[o.rules.mode];
    if (M.hand) {
      s.players.forEach((p) => {
        for (let i = 0; i < M.hand; i++) p.hand.push(draw(s));
      });
      s.phase = { k: "pick" };
    }
    say(s, -1, `${M.label} rules. ${s.players[0].name} goes first.`, s.startedAt);
    return s;
  }
  function draw(s) {
    if (!s.deck.length) {
      s.deck = shuffle(s, s.discard);
      s.discard = [];
    }
    if (!s.deck.length) s.deck = shuffle(s, DECK.slice());
    return s.deck.pop();
  }
  function legalMoves(s, seat, card) {
    const M = MODES[s.rules.mode], loose = s.rules.looseHome;
    const P = s.pawns, rivals = rivalSides(s, seat);
    const res = [];
    const isFwd = typeof card === "number" && card !== 4;
    const rivalTrack = () => rivals.flatMap((o) => P[o].map((c, k) => [o, k, c]).filter((x) => x[2] >= 0 && x[2] < TRACK));
    for (const side of sidesOf(s, seat)) {
      const ownAt = (c) => c >= 0 && c !== HOME && P[side].includes(c);
      let exited = false, rebounded = false;
      P[side].forEach((c, k) => {
        if (c === START) {
          const canExit = M.startAny ? isFwd : card === 1 || card === 2;
          if (canExit && !exited && !ownAt(exitSquare(side))) {
            exited = true;
            res.push({ side, k, kind: "exit", path: [exitSquare(side)], label: "Out" });
          }
          if (card === "R" && !rebounded) {
            rebounded = true;
            for (const [o, ok, oc] of rivalTrack()) res.push({ side, k, kind: "rebound", path: [oc], label: "R!", tgt: [o, ok] });
          }
          return;
        }
        if (c === HOME) return;
        const add = (n, dir, kind, label) => {
          const p = walk(side, c, n, dir, loose);
          if (p && !ownAt(p[p.length - 1])) res.push({ side, k, kind, path: p, label });
        };
        if (card === "R") {
          if (M.reboundFour) add(4, 1, "move", "+4");
          return;
        }
        if (card === 4) return add(4, -1, "back", "−4");
        if (card === 10) {
          add(10, 1, "move", "+10");
          add(1, -1, "back", "−1");
          return;
        }
        if (card === 11) {
          add(11, 1, "move", "+11");
          if (c < TRACK) for (const [o, ok, oc] of rivalTrack()) res.push({ side, k, kind: "swap", path: [oc], label: "Swap", tgt: [o, ok] });
          return;
        }
        if (card === 7) {
          add(7, 1, "move", "+7");
          for (let a = 1; a <= 6; a++) {
            const p = walk(side, c, a, 1);
            if (!p) break;
            if (ownAt(p[a - 1])) continue;
            const m = { side, k, kind: "split", path: p, label: String(a), split: a };
            const after = { ...s, pawns: applyMove(s, side, m).pawns };
            if (restMoves(after, seat, 7 - a, [side, k]).length) res.push(m);
          }
          return;
        }
        add(card, 1, "move", "+" + card);
      });
    }
    return res;
  }
  function restMoves(s, seat, n, not) {
    const res = [];
    for (const side of sidesOf(s, seat)) {
      const own = s.pawns[side];
      own.forEach((c, k) => {
        if (side === not[0] && k === not[1] || c === START || c === HOME) return;
        const p = walk(side, c, n, 1, s.rules.looseHome);
        const end = p?.[p.length - 1];
        if (p && !(end >= 0 && end !== HOME && own.includes(end))) res.push({ side, k, kind: "move", path: p, label: "+" + n });
      });
    }
    return res;
  }
  function applyMove(s, side, m) {
    const P = s.pawns.map((a) => a.slice());
    const bumped = [];
    let slid = null;
    let land = m.path[m.path.length - 1];
    const from = P[side][m.k];
    if (m.kind === "swap") {
      const [o, ok] = m.tgt;
      P[o][ok] = from;
    } else if (land >= 0 && land < TRACK) {
      P.forEach((arr, o) => {
        if (o !== side) arr.forEach((c, i) => {
          if (c === land) {
            arr[i] = START;
            bumped.push([o, i]);
          }
        });
      });
    }
    const sl = land >= 0 && land < TRACK ? SLIDE_AT[land] : void 0;
    if (sl && sl.side !== side) {
      P.forEach((arr, o) => arr.forEach((c, i) => {
        if (c > sl.from && c <= sl.to && !(o === side && i === m.k)) {
          arr[i] = START;
          bumped.push([o, i]);
        }
      }));
      slid = { from: sl.from, to: sl.to };
      land = sl.to;
    }
    P[side][m.k] = land;
    return { pawns: P, bumped, slid, from };
  }
  var canAct = (s, seat) => s.phase.k !== "over" && s.cur === seat;
  var anyPlayable = (s, seat) => s.players[seat].hand.some((c) => legalMoves(s, seat, c).length > 0);
  function apply(s, seat, a, now = Date.now()) {
    if (!canAct(s, seat)) return { ok: false, error: "It is not your turn" };
    const M = MODES[s.rules.mode], p = s.players[seat], ph = s.phase;
    switch (a?.t) {
      case "draw": {
        if (ph.k !== "draw") return { ok: false, error: M.hand ? "Pick a card from your hand" : "Finish your move first" };
        const card = draw(s);
        s.shown = card;
        const moves = legalMoves(s, seat, card);
        if (!moves.length) {
          say(s, seat, `${p.name} drew ${cardName(card)}: no move, turn passes.`, now);
          s.discard.push(card);
          endTurn(s, M.drawAgain && card === 2, now);
          return { ok: true };
        }
        s.phase = { k: "move", card, moves, canPass: card === 11 && moves.every((m) => m.kind === "swap"), h: null };
        return { ok: true };
      }
      case "select": {
        if (!M.hand || ph.k !== "pick" && !(ph.k === "move" && ph.h !== null)) return { ok: false, error: "You can’t pick a card now" };
        const h = Number(a.h);
        const card = p.hand[h];
        if (card === void 0) return { ok: false, error: "No such card" };
        const moves = legalMoves(s, seat, card);
        if (!moves.length) return { ok: false, error: `${cardName(card)} can’t move any pawn right now` };
        s.phase = { k: "move", card, moves, canPass: card === 11 && moves.every((m) => m.kind === "swap"), h };
        return { ok: true };
      }
      case "discard": {
        if (!M.hand || ph.k !== "pick" && !(ph.k === "move" && ph.h !== null)) return { ok: false, error: "You can’t throw away a card now" };
        if (anyPlayable(s, seat)) return { ok: false, error: "You have a card that can move, so you must play" };
        const h = Number(a.h);
        if (p.hand[h] === void 0) return { ok: false, error: "No such card" };
        const [card] = p.hand.splice(h, 1);
        s.discard.push(card);
        s.shown = card;
        p.hand.push(draw(s));
        say(s, seat, `${p.name} couldn’t move and threw away a ${cardName(card)}.`, now);
        endTurn(s, false, now);
        return { ok: true };
      }
      case "pass": {
        if (ph.k !== "move" || !ph.canPass) return { ok: false, error: "You have to move" };
        say(s, seat, `${p.name} chose not to swap.`, now);
        finishPlay(s, seat, ph.card, ph.h, now);
        return { ok: true };
      }
      case "move": {
        if (ph.k !== "move" && ph.k !== "split2") return { ok: false, error: M.hand ? "Pick a card first" : "Draw a card first" };
        const m = ph.moves[Number(a.i)];
        if (!m) return { ok: false, error: "That move is not allowed" };
        doMove(s, seat, m, now);
        if (teamDone(s, seat)) {
          const card = ph.k === "split2" ? 7 : ph.card;
          if (ph.h !== null) p.hand.splice(ph.h, 1);
          s.discard.push(card);
          s.shown = card;
          win(s, seat, now);
          return { ok: true };
        }
        if (m.kind === "split") {
          const rest = restMoves(s, seat, 7 - m.split, [m.side, m.k]);
          if (rest.length) {
            s.phase = { k: "split2", card: 7, moves: rest, h: ph.h };
            return { ok: true };
          }
        }
        finishPlay(s, seat, ph.k === "split2" ? 7 : ph.card, ph.h, now);
        return { ok: true };
      }
    }
    return { ok: false, error: "Unknown action" };
  }
  function doMove(s, seat, m, now) {
    const p = s.players[seat];
    const r = applyMove(s, m.side, m);
    s.pawns = r.pawns;
    s.seq++;
    s.last = { seq: s.seq, seat, side: m.side, k: m.k, kind: m.kind, from: r.from, path: m.path, slid: r.slid, bumped: r.bumped, swap: m.kind === "swap" ? m.tgt : null };
    const mine = m.side === p.side ? "" : ` ${SIDE_NAMES[m.side]}’s pawn`;
    let text = m.kind === "exit" ? `${p.name} brought${mine || " a pawn"} out of Start` : m.kind === "rebound" ? `${p.name} played Rebound! on ${nameOf(s, m.tgt[0])}` : m.kind === "swap" ? `${p.name} swapped places with ${nameOf(s, m.tgt[0])}` : `${p.name} moved${mine} ${m.kind === "back" ? "back " : ""}${m.path.length}`;
    if (m.kind === "rebound") p.stats.rebounds++;
    if (m.kind === "swap") p.stats.swaps++;
    if (r.slid) {
      p.stats.slides++;
      text += ", rode a slide";
    }
    r.bumped.forEach(([o]) => {
      const victim = s.players.find((x) => x.side === o);
      if (victim) victim.stats.bumped++;
      if (!sidesOf(s, seat).includes(o)) p.stats.bumps++;
    });
    const told = m.kind === "rebound" ? r.bumped.slice(1) : r.bumped;
    if (told.length) text += `, bumped ${[...new Set(told.map(([o]) => nameOf(s, o)))].join(" and ")}`;
    if (s.pawns[m.side][m.k] === HOME) text += ", reached Home";
    say(s, seat, text + ".", now);
  }
  function finishPlay(s, seat, card, h, now) {
    const M = MODES[s.rules.mode], p = s.players[seat];
    if (M.hand && h !== null) {
      p.hand.splice(h, 1);
      p.hand.push(draw(s));
    }
    s.discard.push(card);
    s.shown = card;
    endTurn(s, M.drawAgain && card === 2, now);
  }
  function endTurn(s, again, now) {
    s.players[s.cur].stats.turns++;
    s.turns++;
    if (again) say(s, s.cur, `${s.players[s.cur].name} played a 2 and goes again.`, now);
    else {
      s.cur = (s.cur + 1) % s.players.length;
      if (s.cur === 0) s.round++;
    }
    s.phase = MODES[s.rules.mode].hand ? { k: "pick" } : { k: "draw" };
  }
  function teamDone(s, seat) {
    return sidesOf(s, seat).every((side) => s.pawns[side].every((c) => c === HOME));
  }
  var homeCount = (s, side) => s.pawns[side].filter((c) => c === HOME).length;
  var left = (s, side) => s.pawns[side].reduce((t, c) => t + remaining(side, c), 0);
  function win(s, seat, now) {
    const M = MODES[s.rules.mode];
    s.winner = seat;
    s.endedAt = now;
    const team = isTeams(s);
    const who = team ? `${s.players[seat].name} and ${s.players[(seat + 2) % 4].name}` : s.players[seat].name;
    s.phase = { k: "over", reason: `${who} got every pawn Home` };
    say(s, -1, `${who} win${team ? "" : "s"}!`, now);
    const rows = s.players.map((p, i) => {
      const home = homeCount(s, p.side);
      let homePts = 0, bumpPts = 0, bonus = 0, total;
      if (M.hand) {
        homePts = 5 * home;
        bumpPts = p.stats.bumps;
        if (i === seat) {
          const rivals = s.players.filter((_, j) => j !== seat).map((q) => homeCount(s, q.side));
          bonus = rivals.reduce((t, h) => t + 2 * (s.rules.pawns - h), 0);
          const most = Math.max(0, ...rivals);
          bonus += most === 0 ? 30 : most <= 1 ? 20 : most <= 2 ? 10 : 0;
        }
        total = homePts + bumpPts + bonus;
      } else total = home;
      return { seat: i, home, bumps: p.stats.bumps, homePts, bumpPts, bonus, total, key: 0, place: 0 };
    });
    const teamKey = (i) => {
      const sides = team ? [s.players[i].side, s.players[(i + 2) % 4].side] : [s.players[i].side];
      const h = sides.reduce((t, x) => t + homeCount(s, x), 0), l = sides.reduce((t, x) => t + left(s, x), 0);
      return (teamOf(s, i) === teamOf(s, seat) ? 1e6 : 0) + h * 1e3 - l;
    };
    rows.forEach((r) => {
      r.key = M.hand ? r.total * 1e3 + r.home : teamKey(r.seat);
    });
    const sorted = [...rows].sort((a, b) => b.key - a.key);
    sorted.forEach((r, i) => {
      r.place = i > 0 && sorted[i - 1].key === r.key ? sorted[i - 1].place : team ? teamOf(s, r.seat) === teamOf(s, seat) ? 1 : 2 : i + 1;
    });
    if (team) rows.forEach((r) => {
      r.place = teamOf(s, r.seat) === teamOf(s, seat) ? 1 : 2;
    });
    s.final = rows.map(({ key: _k, ...r }) => r);
  }

  // packages/rules/src/bots.ts
  var WEIGHTS = { 0: { rival: 0, danger: false, noise: 0 }, 1: { rival: 0, danger: false, noise: 4 }, 2: { rival: 1, danger: false, noise: 1.5 }, 3: { rival: 1.4, danger: true, noise: 0 } };
  function score(P, mine, rivals, w) {
    let v = 0;
    for (const side of mine) for (const c of P[side]) {
      v += 66 - remaining(side, c);
      if (c === HOME) v += 12;
      else if (c >= SAFE) v += 5;
    }
    for (const o of rivals) for (const c of P[o]) v -= w.rival * (66 - remaining(o, c)) / 2;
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
  function value(s, seat, m, w) {
    const mine = sidesOf(s, seat), rivals = rivalSides(s, seat);
    const base = score(s.pawns, mine, rivals, w);
    const after = applyMove(s, m.side, m).pawns;
    if (m.kind === "split") {
      const t = { ...s, pawns: after };
      const rest = restMoves(t, seat, 7 - m.split, [m.side, m.k]);
      if (!rest.length) return -1e9;
      return Math.max(...rest.map((r) => score(applyMove(t, r.side, r).pawns, mine, rivals, w))) - base;
    }
    return score(after, mine, rivals, w) - base;
  }
  function best(s, seat, moves, level, rnd) {
    if (level === 0) return { i: Math.floor(rnd() * moves.length), v: 0 };
    const w = WEIGHTS[level];
    let bi = 0, bv = -Infinity;
    moves.forEach((m, i) => {
      const v = value(s, seat, m, w) + rnd() * w.noise;
      if (v > bv) {
        bv = v;
        bi = i;
      }
    });
    return { i: bi, v: bv };
  }
  var KEEP = { R: 8, 4: 4, 11: 3, 7: 2, 10: 2 };
  var THROW = [12, 8, 5, 3, 1, 2, 10, 7, 11, 4, "R"];
  function botAction(s, level, seat, rnd = Math.random) {
    const ph = s.phase;
    if (s.cur !== seat || ph.k === "over") return null;
    if (ph.k === "draw") return { t: "draw" };
    if (ph.k === "pick") {
      const hand = s.players[seat].hand;
      if (!anyPlayable(s, seat)) {
        const h = level === 0 ? Math.floor(rnd() * hand.length) : hand.findIndex((c) => c === THROW.find((t) => hand.includes(t)));
        return { t: "discard", h: Math.max(0, h) };
      }
      let bh = -1, bv = -Infinity;
      hand.forEach((c, h) => {
        const moves = legalMoves(s, seat, c);
        if (!moves.length) return;
        let v = level === 0 ? rnd() : best(s, seat, moves, level, rnd).v;
        if (level === 3) v -= KEEP[String(c)] ?? 0;
        if (v > bv) {
          bv = v;
          bh = h;
        }
      });
      return { t: "select", h: bh };
    }
    if (ph.k === "move" || ph.k === "split2") {
      const b = best(s, seat, ph.moves, level, rnd);
      if (ph.k === "move" && ph.canPass && level >= 2 && b.v < 0) return { t: "pass" };
      return { t: "move", i: b.i };
    }
    return null;
  }

  // car/src/kit.ts
  var sdk = () => window.BackseatGames;
  var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var $ = (sel) => document.querySelector(sel);
  async function run(game2) {
    const m = await sdk().start();
    const ctx2 = {
      state: m.state ?? game2.create(m),
      seats: m.seats,
      options: m.options || {},
      busy: false,
      save: () => {
        void sdk().save(ctx2.state, game2.status(ctx2.state, ctx2.seats));
      },
      done: async () => {
        if (ctx2.busy) return;
        ctx2.busy = true;
        try {
          for (; ; ) {
            ctx2.save();
            const t = game2.turn(ctx2.state);
            if (t === null) {
              game2.render(ctx2.state, null);
              await sleep(900);
              await sdk().finish(game2.result(ctx2.state));
              return;
            }
            const seat = ctx2.seats[t];
            if (seat.bot) {
              game2.render(ctx2.state, null);
              await sleep(500);
              await game2.bot(ctx2.state, t, seat.level);
              continue;
            }
            game2.render(ctx2.state, null);
            if (!game2.noCover) await sdk().cover(t, game2.coverNote?.(ctx2.state, t));
            game2.render(ctx2.state, t);
            return;
          }
        } finally {
          ctx2.busy = false;
        }
      }
    };
    game2.ready?.(ctx2);
    await ctx2.done();
    return ctx2;
  }
  function seatsBar(seats, turn, extra = () => "") {
    return `<div class="k-seats">${seats.map((s, i) => `<div class="k-seat ${turn === i ? "on" : ""}" style="--sc:${esc(s.color)}">
    <span class="k-dot">${s.bot ? "🤖" : esc(s.name.slice(0, 1).toUpperCase())}</span><span class="k-nm">${esc(s.name)}</span>${extra(i)}</div>`).join("")}</div>`;
  }

  // car/src/main.ts
  var SIDE_HEX = ["#e5483b", "#2f6fe0", "#f2b705", "#1f9d5b"];
  var SIDE_LIGHT = ["#f6d0cb", "#cfdcf7", "#f8e7ad", "#c9e8d6"];
  var LEVEL = { easy: 0, normal: 1, hard: 2 };
  var U = 100 / 16;
  var ctx;
  var picked = null;
  var ghost = null;
  var key = (side, k) => `${side}:${k}`;
  var pct = (v) => `${(v * U).toFixed(3)}%`;
  var homeCount2 = (s, side) => s.pawns[side].filter((c) => c === HOME).length;
  var movesOf = (s) => s.phase.k === "move" || s.phase.k === "split2" ? s.phase.moves : [];
  function cardHtml(s) {
    const c = s.shown;
    if (c === null) return '<div class="rr-card back"><span>↺</span></div>';
    const what = c === "R" ? "Bump a rival back to Start" : c === 4 ? "Move back 4" : c === 7 ? "Move 7, or split it" : c === 10 ? "Forward 10 or back 1" : c === 11 ? "Forward 11 or swap" : `Forward ${c}`;
    return `<div class="rr-card ${c === "R" ? "rebound" : ""}"><b>${esc(cardName(c))}</b><small>${esc(what)}</small></div>`;
  }
  function targetXY(s, m) {
    if (m.tgt) {
      const [o, ok] = m.tgt;
      return pawnXY(o, ok, s.pawns[o][ok]);
    }
    const end = m.path[m.path.length - 1];
    return pawnXY(m.side, m.k, end);
  }
  function board(s, me) {
    const out = [];
    const zone = (x, y, w, h, cls, style = "", inner = "") => `<div class="${cls}" style="left:${pct(x)};top:${pct(y)};width:${pct(w)};height:${pct(h)};${style}">${inner}</div>`;
    for (let t = 0; t < TRACK; t++) {
      const [x, y] = cellOf(t);
      out.push(zone(x, y, 1, 1, "sq"));
    }
    for (const sl of SLIDES) {
      for (let t = sl.from; t <= sl.to; t++) {
        const [x, y] = cellOf(t);
        out.push(zone(x + 0.18, y + 0.18, 0.64, 0.64, `slide ${t === sl.from ? "head" : t === sl.to ? "tail" : ""}`, `--sc:${SIDE_HEX[sl.side]}`));
      }
    }
    const sides = s.players.map((p) => p.side);
    for (let side = 0; side < 4; side++) {
      const on = sides.includes(side);
      for (let i = 0; i < 5; i++) {
        const [x, y] = rotate(side, 2.5, 1.5 + i);
        out.push(zone(x - 0.5, y - 0.5, 1, 1, "lane", `--sc:${SIDE_HEX[side]};--sl:${SIDE_LIGHT[side]}`));
      }
      const [sx, sy] = rotate(side, 4.9, 2.5);
      out.push(zone(sx - 1.25, sy - 1.25, 2.5, 2.5, `circle start ${on ? "" : "off"}`, `--sc:${SIDE_HEX[side]};--sl:${SIDE_LIGHT[side]}`, "<span>Start</span>"));
      const [hx, hy] = rotate(side, 2.5, 7.4);
      out.push(zone(hx - 1.35, hy - 1.35, 2.7, 2.7, `circle home ${on ? "" : "off"}`, `--sc:${SIDE_HEX[side]};--sl:${SIDE_LIGHT[side]}`, "<span>Home</span>"));
    }
    out.push(`<div class="mid">${cardHtml(s)}<div class="deck">${s.deck.length} cards left</div></div>`);
    const moves = me !== null ? movesOf(s) : [];
    const movable = new Set(moves.map((m) => key(m.side, m.k)));
    for (const p of s.players) {
      s.pawns[p.side].forEach((c, k) => {
        const pos = ghost && ghost.side === p.side && ghost.k === k ? ghost.pos : c;
        const [x, y] = pawnXY(p.side, k, pos);
        const id = key(p.side, k);
        const cls = `pawn ${movable.has(id) ? "can" : ""} ${picked === id ? "sel" : ""} ${ghost && ghost.side === p.side && ghost.k === k ? "walk" : ""}`;
        out.push(`<div class="${cls}" ${movable.has(id) ? `data-pawn="${id}"` : ""} style="left:${pct(x)};top:${pct(y)};--sc:${SIDE_HEX[p.side]}"><i></i></div>`);
      });
    }
    if (picked) {
      moves.forEach((m, i) => {
        if (key(m.side, m.k) !== picked) return;
        const [x, y] = targetXY(s, m);
        out.push(`<button class="target ${m.tgt ? "hit" : ""}" data-move="${i}" style="left:${pct(x)};top:${pct(y)}">${esc(m.label)}</button>`);
      });
    }
    return `<div class="rr-board">${out.join("")}</div>`;
  }
  function moveText(s, m) {
    const who = m.tgt ? s.players.find((p) => p.side === m.tgt[0])?.name ?? SIDE_NAMES[m.tgt[0]] : "";
    if (m.kind === "exit") return "Come out of Start";
    if (m.kind === "rebound") return `Rebound! on ${who}`;
    if (m.kind === "swap") return `Swap places with ${who}`;
    if (m.kind === "split") return `Move ${m.split}, then the rest with another pawn`;
    return m.kind === "back" ? `Back ${m.path.length}` : `Forward ${m.path.length}`;
  }
  function render(s, me) {
    const over = s.phase.k === "over";
    const p = s.players[s.cur];
    const moves = me !== null ? movesOf(s) : [];
    const mine = moves.filter((m) => key(m.side, m.k) === picked);
    let msg;
    if (over) msg = `<b>${esc(s.phase.k === "over" ? s.phase.reason : "")}</b>!`;
    else if (me === null) msg = `${esc(p.name)} is playing…`;
    else if (s.phase.k === "draw") msg = `<b>${esc(p.name)}</b>, draw a card.`;
    else if (s.phase.k === "split2") msg = `Now move <b>another pawn</b> the rest of the 7.`;
    else if (picked) msg = `Tap a glowing spot on the board, or a button below.`;
    else msg = `Tap one of your <b>glowing pawns</b>.`;
    const buttons = me === null || over ? "" : s.phase.k === "draw" ? '<button class="bsg-btn" id="draw">Draw a card</button>' : mine.map((m) => `<button class="bsg-btn2" data-move="${moves.indexOf(m)}">${esc(moveText(s, m))}</button>`).join("") + (s.phase.k === "move" && s.phase.canPass ? '<button class="bsg-btn2" id="pass">Don’t swap</button>' : "");
    document.body.innerHTML = `
    <div class="k-top"><div class="k-title">↺ Rebound Rush</div>${seatsBar(
      ctx.seats,
      over ? null : s.cur,
      (i) => `<span class="side" style="background:${SIDE_HEX[s.players[i].side]}"></span><b>${homeCount2(s, s.players[i].side)}/${s.rules.pawns}</b>`
    )}</div>
    <div class="k-main">
      <div class="k-stage">${board(s, me)}</div>
      <div class="k-side">
        <div class="k-msg">${msg}</div>
        <div class="k-actions">${buttons}</div>
        <div class="k-log">${s.log.slice(-6).map((l) => `<div>${esc(l.text)}</div>`).join("")}</div>
      </div>
    </div>`;
    if (me === null || over) return;
    $("#draw")?.addEventListener("click", () => act(me, { t: "draw" }));
    $(".mid")?.addEventListener("click", () => {
      if (s.phase.k === "draw") void act(me, { t: "draw" });
    });
    $("#pass")?.addEventListener("click", () => act(me, { t: "pass" }));
    document.querySelectorAll("[data-pawn]").forEach((b) => b.addEventListener("click", () => {
      picked = b.dataset.pawn;
      render(s, me);
    }));
    document.querySelectorAll("[data-move]").forEach((b) => b.addEventListener("click", () => act(me, { t: "move", i: Number(b.dataset.move) })));
  }
  function autoPick(s) {
    const ids = [...new Set(movesOf(s).map((m) => key(m.side, m.k)))];
    picked = ids.length === 1 ? ids[0] : null;
  }
  async function step(seat, a) {
    const s = ctx.state;
    if (a.t === "move") {
      const m = movesOf(s)[a.i];
      if (!m) return false;
      picked = null;
      if (m.kind !== "swap" && m.kind !== "rebound") {
        for (const pos of m.path) {
          ghost = { side: m.side, k: m.k, pos };
          render(s, null);
          await sleep(m.path.length > 6 ? 110 : 170);
        }
        ghost = null;
      }
    }
    const r = apply(s, seat, a);
    if (!r.ok) {
      picked = null;
      return false;
    }
    render(s, null);
    await sleep(a.t === "draw" ? 650 : 450);
    if (s.last && a.t === "move" && s.last.slid) await sleep(350);
    return true;
  }
  async function act(seat, a) {
    if (ctx.busy) return;
    ctx.busy = true;
    const before = ctx.state.turns;
    await step(seat, a);
    ctx.busy = false;
    const s = ctx.state;
    if (s.phase.k === "over" || s.turns !== before) {
      picked = null;
      await ctx.done();
      return;
    }
    ctx.save();
    autoPick(s);
    render(s, seat);
  }
  var game = {
    ready: (c) => {
      ctx = c;
    },
    create(m) {
      const mode = m.options.mode === "classic" ? "classic" : "modern";
      const rules = { ...MODES[mode].defaults, looseHome: m.options.easyHome === true };
      return createGame({ rules, ladder: null, players: m.seats.map((x) => ({ id: `seat${x.seat}`, name: x.name, bot: x.bot, level: LEVEL[x.level ?? "normal"] ?? 1 })) });
    },
    turn: (s) => s.phase.k === "over" ? null : s.cur,
    result(s) {
      const places = s.players.map((_, i) => s.final.find((f) => f.seat === i).place);
      return {
        places,
        stats: s.players.map((p) => ({ home: homeCount2(s, p.side), bumps: p.stats.bumps, slides: p.stats.slides, rebounds: p.stats.rebounds })),
        endReason: s.phase.k === "over" ? s.phase.reason : "",
        rounds: s.round
      };
    },
    status: (s) => `${s.players[s.cur].name}’s turn · ${Math.max(...s.players.map((p) => homeCount2(s, p.side)))} of ${s.rules.pawns} pawns Home`,
    render(s, me) {
      if (me !== null) autoPick(s);
      render(s, me);
    },
    async bot(s, seat) {
      const level = s.players[seat].level;
      const before = s.turns;
      for (let guard = 0; guard < 6 && s.turns === before && s.phase.k !== "over"; guard++) {
        const a = botAction(s, level, seat);
        if (!a) break;
        if (a.t === "move") {
          const m = movesOf(s)[a.i];
          if (m) {
            picked = key(m.side, m.k);
            render(s, null);
            await sleep(450);
          }
        }
        if (!await step(seat, a)) break;
      }
      picked = null;
      await sleep(300);
    },
    coverNote(s, seat) {
      const l = [...s.log].reverse().find((x) => x.seat >= 0);
      return l ? `${l.text} Pass the screen to ${s.players[seat].name}.` : void 0;
    }
  };
  void run(game);
})();
