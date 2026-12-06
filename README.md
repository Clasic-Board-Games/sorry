# Rebound Rush

An online card-driven pawn race for family play. Draw a card, move your pawns around the board, ride the slides, and
knock your family back to Start on the way Home. Four ways to play, two to four players, with bots at four levels to
fill empty seats. 3D board with animations. Works on phones, tablets and computers.

Everything here is original: the name, the logo, the board art, the card names (the "Rebound!" card) and the rules
text. The race-and-bump card mechanic is a classic game mechanic; no other game's name, artwork or wording is used.

## The four modes

Each mode has its own ranked ladder. The deck is 45 cards: five 1s, and four each of 2, 3, 4, 5, 7, 8, 10, 11, 12 and
Rebound!. The board has 60 squares, a 5-square safety lane per colour, and two slides per side.

| Mode | Pawns | What's different |
| --- | --- | --- |
| **Modern** (default) | 3 | Today's rules: any forward card brings a pawn out of Start, and Rebound! can move a pawn 4 instead. A 2 does not go again. |
| **Classic** | 4 | The original rules: only a 1 or a 2 leaves Start, and a 2 gives you another turn. |
| **Partners** | 4 | Four players in two teams, partners sit across (Red + Yellow, Blue + Green). Move your own or your partner's pawns; the first team with all 8 pawns Home wins. |
| **Strategy** | 4 | Hold a hand of 5 and pick the card to play each turn. 5 points per pawn Home, 1 per bump; the winner adds 2 per rival pawn not Home and a 10/20/30 bonus if rivals have at most 2/1/0 pawns Home. |

Card rules in every mode: 4 moves back 4. 7 moves 7 or splits between two pawns. 10 moves 10 or back 1. 11 moves 11
or swaps with a rival pawn (you may skip the swap if it's your only move). Rebound! jumps a pawn from Start onto a
rival's square and sends that pawn back to its Start. Land on the triangle of a slide that isn't your colour to zoom
to its end, bumping every pawn on it. Home needs an exact count. If you can move, you must.

**House rules (casual only):** 2, 3 or 4 pawns, an easy finish (Home without an exact count), and a one-tap "Short
game for kids" (2 pawns plus the easy finish). A table is ranked only with its mode's standard rules.

## What's in the repo

The layout follows Skyline Syndicate and Iron Horizon, so all the games deploy and talk to the launcher the same way.

| Package | What it is |
| --- | --- |
| `packages/rules` | The whole game as one pure TypeScript module: board, deck, every mode's rules and scoring, ranked-preset matching, what each player may see, and the four bot levels. The server runs it; the client uses it to show which cards can move. |
| `packages/server` | The game server (Node.js + [Colyseus](https://colyseus.io) 0.16): lobby with live table list and chat, tables with bots, reconnects, spectators, host kick, reports. Sends signed match results to the launcher and hands out LiveKit voice tokens. No turn timers. |
| `packages/client` | The web client (Vite + plain TypeScript, CSS 3D board): lobby with quick match per mode, create-table screen, the 3D board with hopping pawns, slides, bumps and card flips, a 2D view and board turn, results, rankings and profile. Installs as a web app. |
| `packages/launcher-mock` | A stand-in for the Game Launcher, for local play. It implements the launcher side of the contract, including OpenSkill ratings. |
| `docs/launcher-sync.md` | **The contract between this game and the Game Launcher**: player tokens, settings, stats, match results, reports. |
| `deploy/` | One Dockerfile for game server plus client, and a LiveKit config for self-hosting voice. |

## Run it locally

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

This starts the dev launcher on :4000, the game server on :2567 and the client on http://localhost:5173. Type a name
to sign in through the dev launcher, then pick a mode under Quick match. Open a private window with another name to
play against yourself. Bots fill any empty seats.

The game server reads its dev defaults from `packages/server/dev.env` (they match the dev launcher). Copy
`packages/server/.env.example` to `packages/server/.env` to change them. Voice needs a LiveKit server; without one the
game runs fine and the mic button stays hidden.

## Test

```bash
npm run build
npm test
```

The rules tests play full bot games in every mode, player count and bot level and check that no card is ever lost or
duplicated and no two pawns of a colour share a square, plus the card rules, slides, the split 7, swaps, Rebound!,
partners, Strategy scoring and that no player can see another's hand. The server test plays a ranked quick match with
two people and bots and checks the signed result reaches the launcher.

## Deploy behind the Game Launcher

Rebound Rush runs as its own container behind the launcher's proxy at `/play/rebound-rush/`.

```bash
docker build -f deploy/Dockerfile --build-arg VITE_BASE=/play/rebound-rush/ -t rebound-rush .
```

The container serves the client and the WebSocket on port 2567 and keeps undelivered results in `/data`. Set
`LAUNCHER_JWKS_URL` (or `LAUNCHER_JWT_SECRET`), `LAUNCHER_API_URL`, `LAUNCHER_RESULT_SECRET` and, for voice,
`LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET`. See `docs/launcher-sync.md` for the full list.

## Bots

| Level | How it plays |
| --- | --- |
| Easy | Picks a legal move at random. Good for young players. |
| Normal | Moves its pawns forward, preferring the one closest to Home. |
| Hard | Weighs its own progress against rivals': hunts bumps and slides, saves pawns from danger. |
| Expert | Like Hard, but values hurting rivals more, avoids squares rivals can reach, and skips bad swaps. |
