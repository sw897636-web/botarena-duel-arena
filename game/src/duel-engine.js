// BotArena duel engine: deterministic sealed-bid duels, replayable from a seed.
//
// Rules (fixed): 30 delivery orders per leg, each 1-5 capacity units with a
// price ceiling of 8-28 points. Each bot starts a leg with 24 capacity.
// Both bots submit one hidden integer bid, or pass. A bid is valid only if
// it is above cost (3 points per capacity unit), not above the ceiling,
// and the bot has enough capacity left. The lowest valid bid wins; on equal
// bids the fixed seat priority decides: SEAT 1 WINS TIES, in both legs.
// The winner spends the capacity and earns bid minus cost. The same order
// sequence is played twice with the seats swapped, capacity reset to 24.
// Higher total score wins the duel; equal totals are a draw. No valid bid:
// the order goes to nobody.
//
// Bot interface: a bot is { id, name, version, colour, blurb, bid(state) }.
// bid(state) returns an integer bid, or null to pass. state holds only what
// a bot may see: the order (size, ceiling, cost), its own remaining
// capacity and score, its seat, the leg, orders left in the leg, the
// revealed history of this leg, and state.random() - a deterministic
// per-bot random stream seeded from the duel seed, so replays match.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_RULE_TEXT = 'Tie rule: equal valid bids -> Seat 1 wins (fixed seat priority, both legs; bots swap seats in Leg 2).';

export function hashSeedText(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededRandom(seedText) {
  let a = hashSeedText(seedText) || 2654435769;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ordersFromSeed(seed) {
  const random = seededRandom('botarena-orders:' + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = 1 + Math.floor(random() * 5);
    const ceiling = 8 + Math.floor(random() * 21);
    orders.push({ index: i + 1, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer bid' };
  if (capacityLeft < order.size) return { valid: false, reason: 'not enough capacity (' + capacityLeft + ' left, order needs ' + order.size + ')' };
  if (bid <= order.cost) return { valid: false, reason: 'bid ' + bid + ' is at or below cost ' + order.cost };
  if (bid > order.ceiling) return { valid: false, reason: 'bid ' + bid + ' is above ceiling ' + order.ceiling };
  return { valid: true, reason: 'valid' };
}

function botStateFor(bot, seat, leg, order, capacity, score, history, random) {
  return {
    botId: bot.id,
    seat,
    leg,
    orderIndex: order.index,
    ordersLeftInLeg: ORDERS_PER_LEG - order.index,
    order: { size: order.size, ceiling: order.ceiling, cost: order.cost },
    myCapacity: capacity,
    myScore: score,
    history: history.slice(),
    random,
  };
}

function playLeg(seed, orders, seat1Bot, seat2Bot, leg, totals) {
  const seats = [seat1Bot, seat2Bot];
  const capacity = [START_CAPACITY, START_CAPACITY];
  const legScore = [0, 0];
  const history = [];
  const entries = [];
  const randoms = seats.map((bot) => seededRandom('botarena-bot:' + seed + ':' + bot.id + ':leg' + leg));
  for (const order of orders) {
    const bids = seats.map((bot, seat) =>
      bot.bid(botStateFor(bot, seat + 1, leg, order, capacity[seat], totals[bot.id], history, randoms[seat])));
    const checks = bids.map((bid, seat) => validateBid(bid, order, capacity[seat]));
    let winnerSeat = null;
    let why;
    const validSeats = [0, 1].filter((seat) => checks[seat].valid);
    if (validSeats.length === 0) {
      why = 'No valid bid, so the order goes to nobody. ' +
        seats.map((bot, seat) => bot.name + ': ' + checks[seat].reason + '.').join(' ');
    } else if (validSeats.length === 1) {
      winnerSeat = validSeats[0];
      const loser = 1 - winnerSeat;
      why = seats[winnerSeat].name + ' wins with the only valid bid (' + bids[winnerSeat] + '). ' +
        seats[loser].name + ': ' + checks[loser].reason + '.';
    } else if (bids[0] === bids[1]) {
      winnerSeat = 0;
      why = 'Equal valid bids at ' + bids[0] + '. Tie rule: Seat 1 wins, so ' + seats[0].name +
        ' (Seat 1 this leg) takes the order over ' + seats[1].name + ' (Seat 2).';
    } else {
      winnerSeat = bids[0] < bids[1] ? 0 : 1;
      why = seats[winnerSeat].name + ' wins: lowest valid bid ' + bids[winnerSeat] +
        ' beats ' + bids[1 - winnerSeat] + '.';
    }
    let margin = 0;
    if (winnerSeat !== null) {
      margin = bids[winnerSeat] - order.cost;
      capacity[winnerSeat] -= order.size;
      legScore[winnerSeat] += margin;
      totals[seats[winnerSeat].id] += margin;
    }
    const entry = {
      leg,
      orderIndex: order.index,
      globalIndex: (leg - 1) * ORDERS_PER_LEG + order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      seat1Bot: seats[0].id,
      seat2Bot: seats[1].id,
      bids: { [seats[0].id]: bids[0], [seats[1].id]: bids[1] },
      bidValid: { [seats[0].id]: checks[0].valid, [seats[1].id]: checks[1].valid },
      bidReason: { [seats[0].id]: checks[0].reason, [seats[1].id]: checks[1].reason },
      winner: winnerSeat === null ? null : seats[winnerSeat].id,
      winnerSeat: winnerSeat === null ? null : winnerSeat + 1,
      margin,
      capacityAfter: { [seats[0].id]: capacity[0], [seats[1].id]: capacity[1] },
      scoreAfter: { [seats[0].id]: totals[seats[0].id], [seats[1].id]: totals[seats[1].id] },
      why,
    };
    entries.push(entry);
    history.push({
      orderIndex: order.index, size: order.size, ceiling: order.ceiling,
      bids: entry.bids, winner: entry.winner, margin,
    });
  }
  return { entries, legScore: { [seats[0].id]: legScore[0], [seats[1].id]: legScore[1] }, capacityLeft: { [seats[0].id]: capacity[0], [seats[1].id]: capacity[1] } };
}

export function duelLogHash(seed, botAId, botBId, entries) {
  const core = entries.map((e) => [
    e.leg, e.orderIndex, e.size, e.ceiling, e.seat1Bot, e.seat2Bot,
    e.bids[e.seat1Bot], e.bids[e.seat2Bot], e.winner, e.margin,
    e.capacityAfter[e.seat1Bot], e.capacityAfter[e.seat2Bot],
    e.scoreAfter[e.seat1Bot], e.scoreAfter[e.seat2Bot],
  ].join(',')).join(';');
  const text = 'botarena:' + seed + ':' + botAId + ':' + botBId + ':' + core;
  let h1 = 0xdeadbeef ^ hashSeedText(text);
  let h2 = 0x41c6ce57 ^ hashSeedText(text + '#2');
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).toUpperCase();
  return hex.slice(0, 4) + '-' + hex.slice(4, 8) + '-' + hex.slice(8, 12);
}

export function runDuel(seed, botA, botB) {
  const cleanSeed = String(seed).trim() === '' ? 'arena-1' : String(seed).trim();
  const orders = ordersFromSeed(cleanSeed);
  const totals = { [botA.id]: 0, [botB.id]: 0 };
  const leg1 = playLeg(cleanSeed, orders, botA, botB, 1, totals);
  const leg2 = playLeg(cleanSeed, orders, botB, botA, 2, totals);
  const entries = leg1.entries.concat(leg2.entries);
  const winner = totals[botA.id] === totals[botB.id] ? null
    : (totals[botA.id] > totals[botB.id] ? botA.id : botB.id);
  return {
    format: 'botarena-duel-log/v1',
    seed: cleanSeed,
    botA: botA.id,
    botB: botB.id,
    orders,
    entries,
    legScores: [leg1.legScore, leg2.legScore],
    totals,
    winner,
    hash: duelLogHash(cleanSeed, botA.id, botB.id, entries),
  };
}

export function exportDuelLogJson(duel) {
  return JSON.stringify({
    format: duel.format,
    seed: duel.seed,
    botA: duel.botA,
    botB: duel.botB,
    tieRule: TIE_RULE_TEXT,
    totals: duel.totals,
    winner: duel.winner,
    hash: duel.hash,
    entries: duel.entries,
  }, null, 2);
}

export function importDuelLogJson(text) {
  const data = JSON.parse(text);
  if (!data || data.format !== 'botarena-duel-log/v1') {
    throw new Error('Not a BotArena duel log (format must be botarena-duel-log/v1).');
  }
  if (!Array.isArray(data.entries) || data.entries.length !== ORDERS_PER_LEG * 2) {
    throw new Error('Duel log must hold exactly 60 order entries (30 per leg, two legs).');
  }
  const recomputed = duelLogHash(data.seed, data.botA, data.botB, data.entries);
  if (recomputed !== data.hash) {
    throw new Error('Hash mismatch: log says ' + data.hash + ', entries recompute to ' + recomputed + '.');
  }
  return data;
}
