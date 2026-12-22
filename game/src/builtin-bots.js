// Built-in BotArena bots. Every bot implements the bot interface from
// duel-engine.js: bid(state) -> integer bid, or null to pass. Bots are
// deterministic: the only randomness available is state.random(), a
// stream seeded from the duel seed, so the same seed replays identically.
//
// To add your own bot, copy one object below, give it a unique id, and add
// it to BUILTIN_BOTS. It then appears in the arena, the round-robin
// leaderboard and the version comparison automatically.

function clampBid(state, wanted) {
  const { size, ceiling, cost } = state.order;
  if (state.myCapacity < size) return null;
  if (ceiling <= cost) return null;
  return Math.max(cost + 1, Math.min(ceiling, Math.round(wanted)));
}

export const sprintBot = {
  id: 'sprint',
  name: 'Sprint',
  version: 'v1',
  colour: '#ffb02e',
  blurb: 'Volume hunter: bids cost+2 or cost+3 and grabs almost every order it can carry.',
  bid(state) {
    const { size, cost } = state.order;
    if (size >= 4 && state.ordersLeftInLeg > 8 && state.order.ceiling < 24) return null;
    return clampBid(state, cost + (size <= 2 ? 2 : 3));
  },
};

export const margeV1Bot = {
  id: 'marge-v1',
  name: 'Marge',
  version: 'v1',
  colour: '#37c8ff',
  blurb: 'Margin keeper v1: asks for about 45% of the headroom between cost and ceiling.',
  bid(state) {
    const { ceiling, cost } = state.order;
    return clampBid(state, cost + Math.max(2, Math.floor((ceiling - cost) * 0.45)));
  },
};

export const margeV2Bot = {
  id: 'marge-v2',
  name: 'Marge',
  version: 'v2',
  colour: '#7ee787',
  blurb: 'Margin keeper v2: margin shrinks as capacity gets scarce or the leg runs out.',
  bid(state) {
    const { size, ceiling, cost } = state.order;
    const capacityPressure = state.myCapacity / Math.max(1, state.ordersLeftInLeg);
    let share = 0.45;
    if (capacityPressure < 0.8) share = 0.28;
    if (state.ordersLeftInLeg <= 5) share = 0.18;
    if (size >= 4 && state.ordersLeftInLeg > 8 && ceiling < 24) return null;
    if (size >= 4 && state.myCapacity < 10) return null;
    return clampBid(state, cost + Math.max(1, Math.floor((ceiling - cost) * share)));
  },
};

export const taktikBot = {
  id: 'taktik',
  name: 'Taktik',
  version: 'v1',
  colour: '#ff5d8f',
  blurb: 'Adaptive: reads revealed opponent bids in this leg and undercuts the pattern by 1.',
  bid(state) {
    const { size, ceiling, cost } = state.order;
    if (size >= 5 && state.ordersLeftInLeg > 8 && ceiling < 25) return null;
    const opponentBids = [];
    for (const past of state.history) {
      for (const [botId, bid] of Object.entries(past.bids)) {
        if (botId !== state.botId && Number.isInteger(bid)) opponentBids.push(bid - past.size * 3);
      }
    }
    if (opponentBids.length === 0) return clampBid(state, cost + 3);
    const typicalMargin = opponentBids.reduce((a, b) => a + b, 0) / opponentBids.length;
    const wanted = cost + Math.max(1, Math.max(2, Math.floor(typicalMargin) - 1));
    if (wanted > ceiling) return clampBid(state, cost + 2);
    return clampBid(state, wanted);
  },
};

export const vaultBot = {
  id: 'vault',
  name: 'Vault',
  version: 'v1',
  colour: '#b18cff',
  blurb: 'Capacity hoarder: only bids when the ceiling pays well per unit, then bids low.',
  bid(state) {
    const { size, ceiling, cost } = state.order;
    const headroomPerUnit = (ceiling - cost) / size;
    if (headroomPerUnit < 1.6 && state.ordersLeftInLeg > 4) return null;
    return clampBid(state, cost + 2);
  },
};

export const zufallFixBot = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  version: 'v1',
  colour: '#4dd0c4',
  blurb: 'Seeded dice: margin drawn from the duel-seeded random stream, fixed per seed.',
  bid(state) {
    const { ceiling, cost } = state.order;
    if (state.random() < 0.12) return null;
    if (state.order.size >= 5 && state.ordersLeftInLeg > 8 && state.random() < 0.6) return null;
    const span = Math.max(1, ceiling - cost);
    return clampBid(state, cost + 1 + Math.floor(state.random() * span * 0.7));
  },
};

export const BUILTIN_BOTS = [sprintBot, margeV1Bot, margeV2Bot, taktikBot, vaultBot, zufallFixBot];

export function botById(id) {
  return BUILTIN_BOTS.find((bot) => bot.id === id) || BUILTIN_BOTS[0];
}

export function botLabel(bot) {
  return bot.name + ' ' + bot.version;
}
