import { HOME, SAFE, SLIDES, START, TRACK, cellOf, exitSquare, pawnXY, rotate, type LastMove, type Move, type Pos } from '@rr/rules';

/** Pawn colours by side: Red, Blue, Yellow, Green. c = main, d = dark, l = light, t = tint. */
export const SIDE = [
  { n: 'Red', c: '#e5483b', d: '#9c2318', l: '#ffb3a8', t: '#f6d0cb' },
  { n: 'Blue', c: '#2f6fe0', d: '#173f8c', l: '#a9c6ff', t: '#cfdcf7' },
  { n: 'Yellow', c: '#f2b705', d: '#9a7100', l: '#ffe58a', t: '#f8e7ad' },
  { n: 'Green', c: '#1f9d5b', d: '#0f5e35', l: '#8fe0b5', t: '#c9e8d6' },
];
const CELL = 40;
const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const NS = 'http://www.w3.org/2000/svg';
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const motionOk = () => !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

/** A pawn's Locker look: the Rebound Rush racer shape (helmet, rocket, knight) and the finish of the player's pawn (trim colour). */
export interface PawnLook { shape?: string; trim?: string; accent?: string }

function pawnSvg(side: number, look: PawnLook | null = null) {
  const s = SIDE[side], g = `pg${side}`, rim = look?.trim ?? s.d, acc = look?.accent ?? look?.trim ?? s.d;
  let head = `<circle cx="15" cy="11" r="8" fill="url(#${g})"/><ellipse cx="12" cy="7.5" rx="2.6" ry="1.8" fill="#fff" opacity=".6"/>`;
  if (look?.shape === 'rocket') head = `<path d="M15 1 Q22 8 22 17 L8 17 Q8 8 15 1 Z" fill="url(#${g})"/><path d="M8 13 L4 19 L8 18 Z M22 13 L26 19 L22 18 Z" fill="${acc}"/><circle cx="15" cy="10" r="2.6" fill="#fff" stroke="${acc}" stroke-width="1.2"/>`;
  else if (look?.shape === 'knight') head = `<circle cx="15" cy="11" r="8" fill="url(#${g})"/><path d="M9 7 L11 2 L13 6 L15 1 L17 6 L19 2 L21 7 Z" fill="${acc}"/><rect x="10" y="10" width="10" height="2.2" rx="1" fill="${acc}" opacity=".9"/>`;
  else if (look?.shape === 'helmet') head = `<circle cx="15" cy="11" r="8" fill="url(#${g})"/><path d="M8.5 11.5 Q15 7.5 21.5 11.5 L21 14 Q15 11 9 14 Z" fill="${acc}" opacity=".9"/><ellipse cx="12" cy="7" rx="2.6" ry="1.6" fill="#fff" opacity=".6"/>`;
  return `<svg xmlns="${NS}" viewBox="0 0 30 48" width="30" height="48" aria-hidden="true"><defs><radialGradient id="${g}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="${s.l}"/><stop offset=".45" stop-color="${s.c}"/><stop offset="1" stop-color="${s.d}"/></radialGradient></defs>`
    + `<path d="M3 42 Q3 36 15 36 Q27 36 27 42 L27 43 Q15 48 3 43 Z" fill="${rim}"/><path d="M3 41 Q3 36 15 36 Q27 36 27 41 Q15 45 3 41 Z" fill="url(#${g})"/><path d="M8 37 Q11 26 12 19 h6 Q19 26 22 37 Z" fill="url(#${g})"/><ellipse cx="15" cy="19" rx="6.5" ry="2" fill="${rim}"/>`
    + head + `</svg>`;
}

export interface PawnState { movable: boolean; selected: boolean; target: boolean }

/**
 * The 3D board: one CSS-3D plane (no WebGL) with the track, slides, safety lanes, Start and Home circles,
 * and standing pawns that hop square by square, zoom down slides and fly back to Start when bumped.
 */
export class Board {
  readonly plane: HTMLDivElement;
  private pawnEls = new Map<string, HTMLDivElement>();
  private looks: (PawnLook | null)[] = [];
  private lookKey = '';
  /** Each side's pawn look from the launcher Locker (null = the normal pawn). Redraws standing pawns when it changes. */
  setLooks(looks: (PawnLook | null)[]) {
    const key = JSON.stringify(looks);
    if (key === this.lookKey) return;
    this.lookKey = key; this.looks = looks;
    for (const [k, el] of this.pawnEls) {
      const side = +k.split('-')[0], svg = el.querySelector('.stand svg');
      if (svg) svg.outerHTML = pawnSvg(side, looks[side] ?? null);
    }
  }
  private mkLayer: HTMLDivElement;
  private shown: Pos[][] = [[], [], [], []];
  private seq = -1;
  private queue: { last: LastMove; to: Pos[][] }[] = [];
  private busy = false;
  private latest: Pos[][] = [[], [], [], []];
  private hops = new Map<string, number>();
  tilt = 50;
  rot = 180;
  letters = false;

  constructor(private host: HTMLElement, private onPawn: (side: number, k: number) => void, private onMarker: (i: number) => void, private onBurst: (text: string) => void) {
    this.plane = document.createElement('div');
    this.plane.className = 'plane';
    this.plane.innerHTML = this.boardHtml();
    this.mkLayer = document.createElement('div');
    this.plane.appendChild(this.mkLayer);
    host.appendChild(this.plane);
    this.plane.addEventListener('click', e => {
      const t = e.target as HTMLElement;
      const mk = t.closest<HTMLElement>('[data-mk]');
      if (mk) return this.onMarker(+mk.dataset.mk!);
      const p = t.closest<HTMLElement>('[data-pawn]');
      if (p) { const [s, k] = p.dataset.pawn!.split('-').map(Number); this.onPawn(s, k); }
    });
    new ResizeObserver(() => this.layout()).observe(host);
  }

  private boardHtml() {
    const h: string[] = ['<div class="shadow"></div>'];
    h.push('<div class="edge" style="left:0;top:640px;width:640px;height:18px;transform:rotateX(-90deg)"></div>');
    h.push('<div class="edge" style="left:0;top:0;width:640px;height:18px;transform:rotateX(-90deg)"></div>');
    h.push('<div class="edge" style="left:0;top:0;width:18px;height:640px;transform:rotateY(90deg)"></div>');
    h.push('<div class="edge" style="left:640px;top:0;width:18px;height:640px;transform:rotateY(90deg)"></div>');
    h.push('<div class="face"></div><div class="logo3">REBOUND<span>RUSH</span></div>');
    for (let s = 0; s < 4; s++) {
      const S = SIDE[s];
      const circ = (cx: number, cy: number, r: number, label: string, solid: boolean) => {
        const [x, y] = rotate(s, cx, cy);
        h.push(`<div class="circ3" style="left:${(x - r) * CELL}px;top:${(y - r) * CELL}px;width:${2 * r * CELL}px;height:${2 * r * CELL}px;background:${solid ? `radial-gradient(circle at 40% 35%,${S.l},${S.c} 60%,${S.d})` : S.t};box-shadow:inset 0 0 0 4px ${S.c},inset 0 -5px 0 rgba(0,0,0,.18)"><b style="color:${solid ? '#fff' : S.d}">${label}</b></div>`);
      };
      circ(4.9, 2.5, 1.35, 'START', false);
      circ(2.5, 7.4, 1.45, 'HOME', true);
      for (let k = 0; k < 5; k++) { const [x, y] = rotate(s, 2.5, 1.5 + k); h.push(`<div class="safe3" style="left:${(x - 0.5) * CELL + 3}px;top:${(y - 0.5) * CELL + 3}px;background:${S.c}"></div>`); }
    }
    for (let t = 0; t < TRACK; t++) {
      const [x, y] = cellOf(t), side = Math.floor(t / 15);
      h.push(`<div class="sq3" style="left:${x * CELL + 2}px;top:${y * CELL + 2}px${t === exitSquare(side) ? `;background:${SIDE[side].t}` : ''}"></div>`);
    }
    for (const sl of SLIDES) {
      const [x1, y1] = cellOf(sl.from), [x2, y2] = cellOf(sl.to), c = SIDE[sl.side], th = 12, horiz = y1 === y2;
      const mx = Math.min(x1, x2), my = Math.min(y1, y2);
      h.push(`<div class="sl3" style="background:${c.c};box-shadow:0 2px 0 ${c.d};${horiz ? `left:${mx * CELL + 20}px;top:${my * CELL + 20 - th / 2}px;width:${Math.abs(x2 - x1) * CELL}px;height:${th}px` : `left:${mx * CELL + 20 - th / 2}px;top:${my * CELL + 20}px;width:${th}px;height:${Math.abs(y2 - y1) * CELL}px`}"></div>`);
      const d = DIR[sl.side];
      const clip = d[0] === 1 ? 'polygon(0 0,100% 50%,0 100%)' : d[0] === -1 ? 'polygon(100% 0,0 50%,100% 100%)' : d[1] === 1 ? 'polygon(0 0,100% 0,50% 100%)' : 'polygon(0 100%,100% 100%,50% 0)';
      h.push(`<div class="slt3" style="left:${x1 * CELL + 7}px;top:${y1 * CELL + 7}px;background:${c.c};clip-path:${clip}"></div>`);
      h.push(`<div class="sld3" style="left:${x2 * CELL + 9}px;top:${y2 * CELL + 9}px;background:${c.c};box-shadow:inset 0 0 0 4px ${c.d}"></div>`);
    }
    return h.join('');
  }

  /** Fit the plane to the stage and apply the camera (tilt and turn). */
  layout() {
    const w = this.host.clientWidth, hgt = this.host.clientHeight;
    if (!w || !hgt) return;
    // Tall phone stages get a lower camera so the board fills more of the height.
    const portrait = hgt > w * 1.1;
    const t = this.on3d ? (portrait ? 36 : 50) : 0;
    this.tilt = t;
    const fitH = t ? hgt / (Math.cos((t * Math.PI) / 180) * 1.05 + 0.45) : hgt;
    // The near edge looks wider under perspective, so a tilted board needs some side room.
    const S = Math.max(0.3, Math.min(t ? w * (portrait ? 0.86 : 0.78) : w, fitH) / 690);
    this.plane.style.transform = `translateY(${t ? -hgt * 0.03 : 0}px) scale(${S}) rotateX(${t}deg) rotateZ(${this.rot}deg)`;
    this.pawnEls.forEach(el => this.standUp(el));
    this.mkLayer.querySelectorAll<HTMLElement>('.mk3 span').forEach(s => (s.style.transform = `rotate(${-this.rot}deg)`));
    // Labels and the centre logo turn with the camera so they always read the right way up.
    this.plane.querySelectorAll<HTMLElement>('.circ3 b').forEach(b => (b.style.transform = `rotate(${-this.rot}deg)`));
    (this.plane.querySelector('.logo3') as HTMLElement).style.transform = `translateZ(.5px) rotate(${-this.rot}deg)`;
  }
  private on3d = true;
  set3d(on: boolean) { this.on3d = on; this.tilt = on ? 50 : 0; this.layout(); }
  get is3d() { return this.on3d; }
  /** Put your own colour at the bottom edge. */
  face(side: number) { this.rot = (side * 90 + 180) % 360; this.layout(); }
  spin() { this.rot += 90; this.layout(); }

  private standUp(el: HTMLElement) {
    (el.querySelector('.stand') as HTMLElement).style.transform = `rotateZ(${-this.rot}deg) rotateX(${-this.tilt}deg)`;
  }

  private el(side: number, k: number) {
    const key = `${side}-${k}`;
    let el = this.pawnEls.get(key);
    if (!el) {
      el = document.createElement('div');
      el.className = 'pawn';
      el.innerHTML = `<span class="shd"></span><span class="ring"></span><div class="hop"><button class="stand" data-pawn="${key}" aria-label="${SIDE[side].n} pawn ${k + 1}">${pawnSvg(side, this.looks[side] ?? null)}<span class="ltr" hidden>${SIDE[side].n[0]}</span></button></div>`;
      this.plane.appendChild(el);
      this.pawnEls.set(key, el);
      this.standUp(el);
    }
    return el;
  }

  private place(side: number, k: number, p: Pos) {
    const el = this.el(side, k), [x, y] = pawnXY(side, k, p);
    el.style.left = `${x * CELL}px`;
    el.style.top = `${y * CELL}px`;
    el.style.zIndex = String(Math.round(y * 10));
  }
  private hop(side: number, k: number, kind: 'hop' | 'fly') {
    const key = `${side}-${k}`, n = (this.hops.get(key) ?? 0) + 1;
    this.hops.set(key, n);
    const h = this.el(side, k).querySelector('.hop') as HTMLElement;
    h.className = 'hop ' + (kind === 'fly' ? (n % 2 ? 'fa' : 'fb') : n % 2 ? 'a' : 'b');
  }
  private mode(side: number, k: number, m: '' | 'glide' | 'fly') {
    const el = this.el(side, k);
    el.classList.toggle('glide', m === 'glide');
    el.classList.toggle('fly', m === 'fly');
  }

  /** Show the latest positions. New moves (by `last.seq`) are animated in order before positions snap. */
  update(pawns: Pos[][], last: LastMove | null) {
    this.latest = pawns.map(a => a.slice());
    if (this.seq < 0 || !last || !motionOk()) {
      this.seq = last?.seq ?? 0;
      this.snap(pawns);
      return;
    }
    if (last.seq > this.seq) {
      if (last.seq === this.seq + 1) this.queue.push({ last, to: this.latest });
      else { this.queue = []; this.snap(pawns); }
      this.seq = last.seq;
      void this.run();
    } else if (!this.busy) this.snap(pawns);
  }

  private snap(pawns: Pos[][]) {
    pawns.forEach((arr, side) => arr.forEach((p, k) => { this.mode(side, k, ''); this.place(side, k, p); }));
    this.shown = pawns.map(a => a.slice());
  }

  get animating() { return this.busy; }

  private async run() {
    if (this.busy) return;
    this.busy = true;
    this.host.classList.add('anim');
    try {
      while (this.queue.length) {
        const { last, to } = this.queue.shift()!;
        const fast = this.queue.length > 1;
        const step = fast ? 70 : 170;
        const { side, k } = last;
        if (last.kind === 'swap' || last.kind === 'rebound') {
          this.mode(side, k, 'glide'); this.place(side, k, last.path[0]); this.hop(side, k, 'hop');
          if (last.swap) { const [o, ok] = last.swap; this.mode(o, ok, 'glide'); this.place(o, ok, last.from); }
          this.onBurst(last.kind === 'swap' ? 'SWAP!' : 'REBOUND!');
          await wait(fast ? 200 : 520);
        } else {
          for (const p of last.path) { this.mode(side, k, ''); this.place(side, k, p); this.hop(side, k, 'hop'); await wait(step); }
        }
        // Landing: slide, bumps.
        if (last.slid) { this.mode(side, k, 'glide'); this.place(side, k, last.slid.to); }
        for (const [o, ok] of last.bumped) { this.mode(o, ok, 'fly'); this.place(o, ok, START); this.hop(o, ok, 'fly'); }
        const home = to[side]?.[k] === HOME && last.path[last.path.length - 1] === HOME;
        const burst = last.slid && last.bumped.length ? 'SLIDE + BUMP!' : last.kind !== 'rebound' && last.bumped.length ? 'BUMPED!' : last.slid ? 'SLIDE!' : home ? 'HOME!' : '';
        if (burst) this.onBurst(burst);
        if (last.slid || last.bumped.length) await wait(fast ? 250 : 820);
        this.snap(this.queue.length ? to : this.latest);
      }
    } finally {
      this.busy = false;
      this.host.classList.remove('anim');
      this.snap(this.latest);
      this.afterAnim?.();
    }
  }
  afterAnim: (() => void) | null = null;

  /** Rings on pawns you can move, the one you picked, and rival pawns a swap or Rebound can take. */
  marks(states: Map<string, PawnState>) {
    this.pawnEls.forEach((el, key) => {
      const st = states.get(key);
      el.classList.toggle('can', !!st?.movable && !st.selected);
      el.classList.toggle('sel', !!st?.selected);
      el.classList.toggle('tgt', !!st?.target);
      (el.querySelector('.ltr') as HTMLElement).hidden = !this.letters;
    });
  }

  /** Tappable markers where the picked pawn can land. */
  markers(moves: { m: Move; i: number }[]) {
    this.mkLayer.innerHTML = moves.map(({ m, i }) => {
      const end = m.path[m.path.length - 1];
      const hot = m.kind === 'swap' || m.kind === 'rebound';
      const [x, y] = hot ? pawnXY(m.tgt![0], m.tgt![1], end) : pawnXY(m.side, m.k, end);
      return `<div class="mk3${hot ? ' hot' : ''}" style="left:${x * CELL}px;top:${y * CELL}px;transform:translateZ(${hot ? 50 : 3}px)"><span class="r"></span><button data-mk="${i}" aria-label="Move here: ${m.label}"><span style="transform:rotate(${-this.rot}deg)">${m.label}</span></button></div>`;
    }).join('');
  }
}

export const SAFE_START = SAFE;
