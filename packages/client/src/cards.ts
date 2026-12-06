import { MODES, type Card, type ModeId } from '@rr/rules';

/** What each card does, as printed on its face. */
export function cardText(c: Card, mode: ModeId): string {
  const M = MODES[mode];
  switch (c) {
    case 1: return 'Move a pawn out of Start, or forward 1.';
    case 2: return `Move a pawn out of Start, or forward 2.${M.drawAgain ? ' Go again.' : ''}`;
    case 3: return `${M.startAny ? 'Out of Start, or forward' : 'Forward'} 3.`;
    case 4: return 'Move a pawn back 4.';
    case 5: return `${M.startAny ? 'Out of Start, or forward' : 'Forward'} 5.`;
    case 7: return 'Forward 7, or split the 7 between two pawns.';
    case 8: return `${M.startAny ? 'Out of Start, or forward' : 'Forward'} 8.`;
    case 10: return 'Forward 10, or back 1.';
    case 11: return 'Forward 11, or swap places with a rival pawn.';
    case 12: return `${M.startAny ? 'Out of Start, or forward' : 'Forward'} 12.`;
    case 'R': return `Jump from Start onto a rival and send them back to Start.${M.reboundFour ? ' Or move a pawn 4.' : ''}`;
  }
}

const BOUNCE = '<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M12 46 A22 22 0 0 1 44 12" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M38 4 L54 10 L42 22 Z" fill="#fff"/><circle cx="30" cy="40" r="9" fill="#ffe58a"/><path d="M22 54 Q22 48 30 48 Q38 48 38 54 Z" fill="#ffe58a"/></svg>';

/** A card face. `flip` plays the turn-over animation (used once when a new card is shown). */
export function cardHtml(c: Card, mode: ModeId, o: { flip?: boolean; small?: boolean } = {}): string {
  const cls = `pc${c === 'R' ? ' rb' : c === 4 ? ' back4' : ''}${o.flip ? ' flip' : ''}`;
  const name = c === 'R' ? 'R!' : String(c);
  const tag = c === 2 && MODES[mode].drawAgain ? '<span class="tag">AGAIN</span>' : c === 7 ? '<span class="tag">SPLIT</span>' : c === 11 ? '<span class="tag">SWAP</span>' : c === 4 ? '<span class="tag">BACK</span>' : '';
  const big = c === 'R' ? `${BOUNCE}<span>REBOUND!</span>` : c === 4 ? '−4' : String(c);
  return `<div class="${cls}"><div class="top"><span class="cn">${name}</span>${tag}</div><div class="big">${big}</div>${o.small ? '' : `<div class="txt">${cardText(c, mode)}</div>`}</div>`;
}
