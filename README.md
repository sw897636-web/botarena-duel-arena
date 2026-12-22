# BotArena - a replayable duel arena for autonomous bots

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/sw897636-web/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/sw897636-web/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete browser app where autonomous bot strategies compete
in sealed-bid duels. Watch a duel live, replay a loss order by order from
its seed, run a round-robin leaderboard, and compare two versions of your
bot on the same opponents and seeds. Every number on screen comes from the
real duel engine in `game/src/duel-engine.js` - there is no mock data.

## How to open

Static files only, no build step, no network requests. Play the hosted
preview at https://sw897636-web.github.io/botarena-duel-arena/game/ or
serve this folder and open the game:

```sh
node serve.ts            # then open http://localhost:8080/game/
# or any static server, e.g. python3 -m http.server, then /game/
```

Desktop Chrome is the target. The entry program (Node 22, standard library
only) hands the game in:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# writes out/game/, out/screenshots/ and out/dossier.json
```

## The duel rules (exactly as implemented)

- A duel is 30 delivery orders, each of 1 to 5 capacity units with a price
  ceiling of 8 to 28 points. Orders are generated deterministically from
  the seed.
- Each bot starts a leg with 24 capacity units. On every order both bots
  see its size, its ceiling and their own remaining capacity.
- Each bot submits one hidden integer bid, or passes. A bid is valid only
  if it is above the bot's cost (3 points per capacity unit), not above
  the price ceiling, and the bot has enough capacity left.
- The lowest valid bid wins the order. **On equal bids a fixed seat
  priority decides: Seat 1 wins ties, in both legs** (shown on screen).
- The winner spends the capacity and earns its own bid minus its cost.
- Every order sequence is played twice with the seats swapped; capacity
  resets to 24 for the second leg. The higher total score wins the duel;
  equal totals are a draw. No valid bid: the order goes to nobody.

## Screens

1. **Arena** - pick bot A, bot B and a seed; play / pause / step forward /
   step back (or click the 60-order timeline). Both sealed bids, the
   winner and margin, capacity bars, running score, order x/60 across
   both legs, and the seed + duel-log hash in large type.
2. **Replay** - reopen any finished duel from its seed and step every
   order, with a "why" explanation per order, including tie-break and
   invalid-bid callouts. Seed and log hash stay large on screen.
3. **Leaderboard** - round-robin of all built-in bots; every pair plays a
   full duel (both seat orders). W/D/L, league points 3/1/0, average
   score, and a head-to-head matrix on one screen.
4. **Version compare** - version X vs version Y against the same 3
   opponents on the same seeds: score totals, delta, duel wins, and the
   list of orders where the result changed, before and after.
5. **Developer** - the bot interface, live engine self-checks, and JSON
   export / import of a full duel log. Import recomputes the log hash
   from the 60 entries and refuses a tampered log.

## Bot interface

A bot is a plain object; `bid(state)` returns one hidden integer bid, or
`null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: 'v1',
  colour: '#ffb02e', blurb: 'What it does.',
  bid(state) {
    // state.order { size, ceiling, cost }
    // state.myCapacity, state.myScore
    // state.seat (1 wins ties), state.leg
    // state.ordersLeftInLeg, state.history (revealed orders this leg)
    // state.random() - deterministic stream seeded from the duel seed
    return state.order.cost + 2;
  },
};
```

Bots only see what the rules allow: the order, their own capacity and
score, and the revealed history. The only randomness is `state.random()`,
seeded per bot from the duel seed, so replays are bit-identical.

### How to add a bot

Copy a bot in `game/src/builtin-bots.js`, give it a unique `id`, and add
it to `BUILTIN_BOTS`. It then appears in the arena, the round-robin
leaderboard and the version comparison automatically. Six deterministic
bots ship built in: Sprint (volume), Marge v1 and Marge v2 (margin
keepers, the version-compare pair), Taktik (adaptive undercutter), Vault
(capacity hoarder) and Zufall-fix (seeded dice).

## Determinism and the duel-log hash

Same seed + same bots = identical 60-order log. The log hash (shown large
in Arena and Replay, e.g. seed `arena-481`, Sprint v1 vs Marge v2, hash
`5CD5-09FA-58B7`) is computed from every order's size, ceiling, bids,
winner, margin, capacity and score, so any change to the log changes the
hash. Exported logs (`botarena-duel-log/v1` JSON) carry the hash; import
verifies it before replaying.

## Engine self-checks

`node tools/self-check.mjs` (also run live on the Developer screen):

```
PASS  determinism: same seed + bots, identical hash  5CD5-09FA-58B7
PASS  60 orders: 30 per leg, seats swapped  leg1 seat1=sprint, leg2 seat1=marge-v2
PASS  capacity never negative  min left 0
PASS  capacity resets to 24 each leg  first leg-2 order leaves {"marge-v2":24,"sprint":21}
PASS  invalid bids rejected with reasons  bid 9 is at or below cost 9 | bid 21 is above ceiling 20 | not enough capacity (4 left, order needs 5)
PASS  leg margins sum to duel totals  legs 61+44 = totals {"sprint":50,"marge-v2":55}
PASS  export -> import round-trip reproduces hash  5CD5-09FA-58B7
PASS  tampered log refused on import  margin edited, hash mismatch caught
PASS  bot runs a full duel: sprint / marge-v1 / marge-v2 / taktik / vault / zufall-fix
All self-checks passed.
```

## Layout

- `game/index.html` - page shell and styles (no external fonts or scripts)
- `game/src/duel-engine.js` - orders from seed, bid validation, duel
  runner, log hash, `exportDuelLogJson` / `importDuelLogJson`
- `game/src/builtin-bots.js` - the bot interface in action, six bots
- `game/src/arena-app.js` - the five screens
- `main.ts` - entry program writing `game/`, `screenshots/`, `dossier.json`
- `vendor/makefun-game.ts` - make.fun's dossier library, unchanged
- `screenshots/` - 1-arena, 2-replay, 3-leaderboard, 4-compare (1280x800)
- `tools/self-check.mjs` - engine self-checks

MIT licensed; see `LICENSE`.
