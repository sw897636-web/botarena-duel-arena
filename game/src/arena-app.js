// BotArena app: five screens driven by the real duel engine.
// Arena (live duel), Replay (reopen from seed, step order by order),
// Leaderboard (round-robin), Version comparison (X vs Y, same opponents
// and seeds), Developer (bot interface + duel-log JSON export / import).

import { runDuel, validateBid, exportDuelLogJson, importDuelLogJson, TIE_RULE_TEXT, START_CAPACITY } from './duel-engine.js';
import { BUILTIN_BOTS, botById, botLabel } from './builtin-bots.js';

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get('screen') || 'arena',
  arena: {
    botA: params.get('a') || 'sprint',
    botB: params.get('b') || 'marge-v2',
    seed: params.get('seed') || 'arena-481',
    cursor: Number(params.get('at') || 47),
    playing: false,
    timer: null,
    duel: null,
  },
  replay: { botA: 'sprint', botB: 'marge-v2', seed: 'arena-481', cursor: 49, duel: null, imported: false },
  leagueSeed: 'league-1',
  compare: {
    x: 'marge-v1', y: 'marge-v2',
    opponents: ['sprint', 'taktik', 'vault'],
    seeds: 'cmp-1, cmp-2, cmp-3',
  },
};
if (state.screen === 'replay') {
  state.replay.seed = state.arena.seed;
  state.replay.botA = state.arena.botA;
  state.replay.botB = state.arena.botB;
  state.replay.cursor = Number(params.get('at') || 49);
}

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function botOptions(selectedId) {
  return BUILTIN_BOTS.map((bot) =>
    '<option value="' + bot.id + '"' + (bot.id === selectedId ? ' selected' : '') + '>' +
    esc(botLabel(bot)) + '</option>').join('');
}

function seedHashStrip(duel) {
  return '<div class="seedhash"><div><div class="label">SEED</div><div class="value">' + esc(duel.seed) +
    '</div></div><div><div class="label">DUEL-LOG HASH</div><div class="value hash">' + esc(duel.hash) +
    '</div></div><div class="note">Same seed + same bots = identical 60-order log.<br>' +
    'Reopen it any time on the Replay screen.</div></div>';
}

function seatOf(entry, botId) {
  if (!entry) return botId === state.arena.botA ? 1 : 2;
  return entry.seat1Bot === botId ? 1 : 2;
}

function botCardHtml(bot, duel, entry, cursor) {
  const seat = entry ? seatOf(entry, bot.id) : (bot.id === duel.botA ? 1 : 2);
  const score = entry ? entry.scoreAfter[bot.id] : 0;
  const capacity = entry ? entry.capacityAfter[bot.id] : START_CAPACITY;
  const isWinner = entry && entry.winner === bot.id;
  let bidHtml;
  if (!entry) {
    bidHtml = '<div class="bidvalue">?</div><div class="bidnote">sealed bid - step forward to reveal</div>';
  } else if (entry.bids[bot.id] === null) {
    bidHtml = '<div class="bidvalue">PASS</div><div class="bidnote">' + esc(entry.bidReason[bot.id]) + '</div>';
  } else {
    bidHtml = '<div class="bidvalue">' + entry.bids[bot.id] + '</div>' +
      '<div class="bidnote' + (entry.bidValid[bot.id] ? '' : ' bad') + '">' +
      (entry.bidValid[bot.id]
        ? (isWinner ? 'valid bid - wins, earns +' + entry.margin + ' margin' : 'valid bid - beaten')
        : 'invalid: ' + esc(entry.bidReason[bot.id])) + '</div>';
  }
  let capCells = '';
  for (let i = 0; i < START_CAPACITY; i++) capCells += '<i class="' + (i < capacity ? 'full' : '') + '"></i>';
  return '<section class="card botcard' + (isWinner ? ' winner' : '') + '" style="--bot:' + bot.colour + '">' +
    '<div class="botname">' + esc(bot.name) + ' <span class="botver">' + esc(bot.version) + '</span></div>' +
    '<span class="seatbadge' + (seat === 1 ? ' priority' : '') + '">Seat ' + seat +
    (seat === 1 ? ' - wins ties' : '') + '</span>' +
    '<div class="score">' + score + '</div><div class="scorelabel">RUNNING SCORE</div>' +
    '<div class="capbar">' + capCells + '</div>' +
    '<div class="captext">Capacity left: ' + capacity + ' / ' + START_CAPACITY + '</div>' +
    '<div class="bidbox"><div class="bidlabel">SEALED BID REVEALED</div>' + bidHtml + '</div></section>';
}

function stageHtml(duel, cursor) {
  const entry = cursor > 0 ? duel.entries[cursor - 1] : null;
  const next = cursor < 60 ? duel.entries[cursor] : null;
  const shown = entry || next;
  const botA = botById(duel.botA);
  const botB = botById(duel.botB);
  let sizeBlocks = '';
  for (let i = 0; i < shown.size; i++) sizeBlocks += '<i></i>';
  const legNote = shown.leg === 1 ? 'LEG 1 - ' + esc(botLabel(botA)) + ' in Seat 1'
    : 'LEG 2 - seats swapped, ' + esc(botLabel(botB)) + ' in Seat 1, capacity reset to 24';
  let banner;
  if (!entry) banner = 'Order ready - both bids sealed';
  else if (entry.winner) {
    const winner = botById(entry.winner);
    banner = '<span style="color:' + winner.colour + '">' + esc(botLabel(winner)) + ' wins +' + entry.margin + '</span>' +
      ' <span style="font-size:19px;color:var(--muted)">(bid ' + entry.bids[entry.winner] + ' - cost ' + entry.cost + ')</span>';
  } else banner = 'Nobody wins this order';
  let timeline = '';
  duel.entries.forEach((e, i) => {
    let cls = '';
    let style = '';
    if (i < cursor) {
      if (e.winner) { cls = 'done-a'; style = ' style="background:' + botById(e.winner).colour + '"'; }
      else cls = 'done-none';
    }
    if (i === cursor - 1) cls += ' current';
    if (i === 30) cls += ' leg2start';
    timeline += '<i class="' + cls + '"' + style + ' data-goto="' + (i + 1) + '" title="Order ' + (i + 1) + '"></i>';
  });
  let finalHtml = '';
  if (cursor >= 60) {
    const a = duel.totals[duel.botA];
    const b = duel.totals[duel.botB];
    finalHtml = '<div class="finalbanner">Final: ' + esc(botLabel(botA)) + ' ' + a + ' - ' + b + ' ' +
      esc(botLabel(botB)) + ' &nbsp; ' +
      (duel.winner ? esc(botLabel(botById(duel.winner))) + ' wins the duel' : 'Draw - equal totals') +
      '<br><span style="font-size:19px">Leg 1: ' + duel.legScores[0][duel.botA] + '-' + duel.legScores[0][duel.botB] +
      ' &nbsp; Leg 2 (seats swapped): ' + duel.legScores[1][duel.botA] + '-' + duel.legScores[1][duel.botB] + '</span></div>';
  }
  return '<div class="stage">' + botCardHtml(botA, duel, entry, cursor) +
    '<section class="card ordercard"><div class="ordertitle">ORDER ' + shown.globalIndex + ' / 60</div>' +
    '<div class="legtitle">' + legNote + ' &nbsp;|&nbsp; order ' + shown.orderIndex + ' of 30 in leg</div>' +
    '<div class="sizeblocks">' + sizeBlocks + '</div>' +
    '<div class="ordergrid">' +
    '<div class="cell"><div class="num">' + shown.size + '</div><div class="cap">SIZE (CAPACITY UNITS)</div></div>' +
    '<div class="cell"><div class="num">' + shown.ceiling + '</div><div class="cap">PRICE CEILING</div></div>' +
    '<div class="cell"><div class="num">' + shown.cost + '</div><div class="cap">COST (3 / UNIT)</div></div></div>' +
    '<div class="winnerbanner">' + banner + '</div>' +
    (entry ? '<div class="why"><b>Why:</b> ' + esc(entry.why) + '</div>' : '') +
    '</section>' + botCardHtml(botB, duel, entry, cursor) + '</div>' +
    '<div class="tierule">' + esc(TIE_RULE_TEXT) + '</div>' +
    '<div class="timeline">' + timeline + '</div>' + finalHtml;
}

function duelControlsHtml(prefix, view, showPlay) {
  return '<div class="controls">' +
    '<div class="field"><label>Bot A (Seat 1 in Leg 1)</label><select id="' + prefix + '-a">' + botOptions(view.botA) + '</select></div>' +
    '<div class="field"><label>Bot B (Seat 1 in Leg 2)</label><select id="' + prefix + '-b">' + botOptions(view.botB) + '</select></div>' +
    '<div class="field"><label>Seed</label><input type="text" id="' + prefix + '-seed" value="' + esc(view.seed) + '"></div>' +
    '<button class="btn primary" id="' + prefix + '-new">' + (prefix === 'replay' ? 'Reopen from seed' : 'New duel') + '</button>' +
    (showPlay ? '<button class="btn" id="arena-play">' + (view.playing ? 'Pause' : 'Play') + '</button>' : '') +
    '<button class="btn" id="' + prefix + '-back">&#9664; Step back</button>' +
    '<button class="btn" id="' + prefix + '-fwd">Step forward &#9654;</button>' +
    '<div class="field"><label>Order ' + view.cursor + ' / 60</label>' +
    '<input type="range" id="' + prefix + '-range" min="0" max="60" value="' + view.cursor + '"></div></div>';
}

function wireDuelControls(prefix, view, rerender) {
  const on = (id, event, fn) => document.getElementById(id).addEventListener(event, fn);
  on(prefix + '-new', 'click', () => {
    view.botA = document.getElementById(prefix + '-a').value;
    view.botB = document.getElementById(prefix + '-b').value;
    view.seed = document.getElementById(prefix + '-seed').value.trim() || 'arena-481';
    view.duel = runDuel(view.seed, botById(view.botA), botById(view.botB));
    view.cursor = prefix === 'replay' ? 60 : 0;
    if (prefix === 'replay') view.imported = false;
    rerender();
  });
  on(prefix + '-back', 'click', () => { view.cursor = Math.max(0, view.cursor - 1); rerender(); });
  on(prefix + '-fwd', 'click', () => { view.cursor = Math.min(60, view.cursor + 1); rerender(); });
  on(prefix + '-range', 'input', (e) => { view.cursor = Number(e.target.value); rerender(); });
  document.querySelectorAll('[data-goto]').forEach((el) =>
    el.addEventListener('click', () => { view.cursor = Number(el.dataset.goto); rerender(); }));
}

export function renderArenaScreen(root) {
  const view = state.arena;
  if (!view.duel) view.duel = runDuel(view.seed, botById(view.botA), botById(view.botB));
  view.cursor = Math.max(0, Math.min(60, view.cursor));
  root.innerHTML = seedHashStrip(view.duel) + duelControlsHtml('arena', view, true) + stageHtml(view.duel, view.cursor);
  wireDuelControls('arena', view, () => renderArenaScreen(root));
  document.getElementById('arena-play').addEventListener('click', () => {
    view.playing = !view.playing;
    if (view.playing) {
      if (view.cursor >= 60) view.cursor = 0;
      view.timer = setInterval(() => {
        view.cursor += 1;
        if (view.cursor >= 60) { view.playing = false; clearInterval(view.timer); }
        renderArenaScreen(root);
      }, 650);
    } else clearInterval(view.timer);
    renderArenaScreen(root);
  });
}

export function renderReplayScreen(root) {
  const view = state.replay;
  if (!view.duel) view.duel = runDuel(view.seed, botById(view.botA), botById(view.botB));
  view.cursor = Math.max(0, Math.min(60, view.cursor));
  root.innerHTML = seedHashStrip(view.duel) + duelControlsHtml('replay', view, false) +
    (view.imported ? '<p class="note"><b>Imported duel log</b> - hash verified against its 60 entries.</p>' : '') +
    stageHtml(view.duel, view.cursor);
  wireDuelControls('replay', view, () => renderReplayScreen(root));
}

export function roundRobinLeaderboard(baseSeed) {
  const rows = new Map(BUILTIN_BOTS.map((bot) => [bot.id,
    { bot, played: 0, won: 0, drawn: 0, lost: 0, points: 0, score: 0 }]));
  const matrix = {};
  for (let i = 0; i < BUILTIN_BOTS.length; i++) {
    for (let j = i + 1; j < BUILTIN_BOTS.length; j++) {
      const a = BUILTIN_BOTS[i];
      const b = BUILTIN_BOTS[j];
      const duel = runDuel(baseSeed + ':' + a.id + ':' + b.id, a, b);
      matrix[a.id + '|' + b.id] = duel;
      matrix[b.id + '|' + a.id] = duel;
      for (const bot of [a, b]) {
        const row = rows.get(bot.id);
        row.played += 1;
        row.score += duel.totals[bot.id];
        if (duel.winner === bot.id) { row.won += 1; row.points += 3; }
        else if (duel.winner === null) { row.drawn += 1; row.points += 1; }
        else row.lost += 1;
      }
    }
  }
  const table = [...rows.values()].sort((x, y) =>
    y.points - x.points || y.score - x.score || x.bot.id.localeCompare(y.bot.id));
  return { table, matrix };
}

export function renderLeaderboardScreen(root) {
  const { table, matrix } = roundRobinLeaderboard(state.leagueSeed);
  const head = BUILTIN_BOTS.map((bot) => '<th>' + esc(bot.name) + '<br>' + esc(bot.version) + '</th>').join('');
  const matrixRows = BUILTIN_BOTS.map((rowBot) => '<tr><td class="left"><span class="dot" style="background:' +
    rowBot.colour + '"></span>' + esc(botLabel(rowBot)) + '</td>' + BUILTIN_BOTS.map((colBot) => {
      if (rowBot.id === colBot.id) return '<td>-</td>';
      const duel = matrix[rowBot.id + '|' + colBot.id];
      const mine = duel.totals[rowBot.id];
      const theirs = duel.totals[colBot.id];
      const cls = mine > theirs ? 'pos' : (mine < theirs ? 'neg' : '');
      return '<td class="' + cls + '">' + mine + '-' + theirs + '</td>';
    }).join('') + '</tr>').join('');
  const tableRows = table.map((row, i) => '<tr><td>' + (i + 1) + '</td><td class="left"><span class="dot" style="background:' +
    row.bot.colour + '"></span>' + esc(botLabel(row.bot)) + '</td><td>' + row.played + '</td><td>' + row.won +
    '</td><td>' + row.drawn + '</td><td>' + row.lost + '</td><td><b>' + row.points + '</b></td><td>' +
    (row.score / row.played).toFixed(1) + '</td></tr>').join('');
  root.innerHTML =
    '<div class="controls"><div class="field"><label>League seed</label>' +
    '<input type="text" id="league-seed" value="' + esc(state.leagueSeed) + '"></div>' +
    '<button class="btn primary" id="league-run">Run round-robin</button>' +
    '<span class="note">Every pair plays one duel = both seat orders (Leg 1 + Leg 2 swapped). ' +
    'Pair seed: league seed + bot ids. League points 3 / 1 / 0.</span></div>' +
    '<div class="cols2"><section class="card"><h2 class="paneltitle">Leaderboard</h2>' +
    '<table><tr><th>#</th><th class="left">Bot</th><th>P</th><th>W</th><th>D</th><th>L</th><th>Pts</th><th>Avg score</th></tr>' +
    tableRows + '</table></section>' +
    '<section class="card"><h2 class="paneltitle">Head-to-head matrix (row score - column score)</h2>' +
    '<table class="matrix"><tr><th class="left">Bot</th>' + head + '</tr>' + matrixRows + '</table></section></div>';
  document.getElementById('league-run').addEventListener('click', () => {
    state.leagueSeed = document.getElementById('league-seed').value.trim() || 'league-1';
    renderLeaderboardScreen(root);
  });
}

export function compareBotVersions(xId, yId, opponentIds, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  for (const opponentId of opponentIds) {
    const opponent = botById(opponentId);
    let xScore = 0, yScore = 0, xWins = 0, yWins = 0, draws = 0;
    for (const seed of seeds) {
      const duelX = runDuel(seed, botById(xId), opponent);
      const duelY = runDuel(seed, botById(yId), opponent);
      xScore += duelX.totals[xId];
      yScore += duelY.totals[yId];
      if (duelX.winner === xId) xWins += 1; else if (duelX.winner === null) draws += 1;
      if (duelY.winner === yId) yWins += 1;
      duelX.entries.forEach((entryX, i) => {
        const entryY = duelY.entries[i];
        const cat = (entry, versionId) => entry.winner === versionId ? 'version bot'
          : (entry.winner === null ? 'nobody' : 'opponent');
        if (cat(entryX, xId) !== cat(entryY, yId)) {
          changedOrders.push({ opponent, seed, entryX, entryY, xId, yId });
        }
      });
    }
    perOpponent.push({ opponent, xScore, yScore, delta: yScore - xScore, xWins, yWins, draws });
  }
  return { perOpponent, changedOrders };
}

export function renderVersionComparisonScreen(root) {
  const c = state.compare;
  const seeds = c.seeds.split(',').map((s) => s.trim()).filter(Boolean);
  const { perOpponent, changedOrders } = compareBotVersions(c.x, c.y, c.opponents, seeds);
  const xBot = botById(c.x);
  const yBot = botById(c.y);
  const totalDelta = perOpponent.reduce((sum, row) => sum + row.delta, 0);
  const rows = perOpponent.map((row) => '<tr><td class="left"><span class="dot" style="background:' +
    row.opponent.colour + '"></span>' + esc(botLabel(row.opponent)) + '</td><td>' + row.xScore + '</td><td>' +
    row.yScore + '</td><td class="' + (row.delta > 0 ? 'pos' : row.delta < 0 ? 'neg' : '') + '">' +
    (row.delta > 0 ? '+' : '') + row.delta + '</td><td>' + row.xWins + 'W</td><td>' + row.yWins + 'W</td></tr>').join('');
  const nameOf = (entry, versionId) => entry.winner === null ? 'nobody won'
    : botLabel(botById(entry.winner)) + ' won +' + entry.margin;
  const changedHtml = changedOrders.slice(0, 40).map((change) =>
    '<div>vs ' + esc(botLabel(change.opponent)) + ', seed ' + esc(change.seed) + ', order ' +
    change.entryX.globalIndex + ' (Leg ' + change.entryX.leg + ', size ' + change.entryX.size +
    ', ceiling ' + change.entryX.ceiling + '): with <b>' + esc(botLabel(xBot)) + '</b>, ' +
    esc(nameOf(change.entryX, change.xId)) +
    ' &rarr; with <b>' + esc(botLabel(yBot)) + '</b>, ' + esc(nameOf(change.entryY, change.yId)) +
    '</div>').join('') ||
    '<div>No order changed winner between the two versions.</div>';
  root.innerHTML =
    '<div class="controls">' +
    '<div class="field"><label>Version X</label><select id="cmp-x">' + botOptions(c.x) + '</select></div>' +
    '<div class="field"><label>Version Y</label><select id="cmp-y">' + botOptions(c.y) + '</select></div>' +
    c.opponents.map((opp, i) => '<div class="field"><label>Opponent ' + (i + 1) + '</label>' +
      '<select id="cmp-opp-' + i + '">' + botOptions(opp) + '</select></div>').join('') +
    '<div class="field"><label>Seeds (same for X and Y)</label><input type="text" id="cmp-seeds" value="' + esc(c.seeds) + '"></div>' +
    '<button class="btn primary" id="cmp-run">Compare versions</button></div>' +
    '<div class="cols2"><section class="card"><h2 class="paneltitle">' + esc(botLabel(xBot)) + ' vs ' +
    esc(botLabel(yBot)) + ' - same 3 opponents, same seeds</h2>' +
    '<table><tr><th class="left">Opponent</th><th>' + esc(botLabel(xBot)) + '</th><th>' + esc(botLabel(yBot)) +
    '</th><th>Delta Y-X</th><th>X duel wins</th><th>Y duel wins</th></tr>' + rows +
    '<tr><td class="left">Total</td><td>' + perOpponent.reduce((s, r) => s + r.xScore, 0) + '</td><td>' +
    perOpponent.reduce((s, r) => s + r.yScore, 0) + '</td><td class="' + (totalDelta > 0 ? 'pos' : 'neg') + '">' +
    (totalDelta > 0 ? '+' : '') + totalDelta + '</td><td></td><td></td></tr></table>' +
    '<p class="note">Each cell sums ' + seeds.length + ' duel(s) on seeds ' + esc(seeds.join(', ')) +
    '; every duel already plays both seat orders.</p></section>' +
    '<section class="card"><h2 class="paneltitle">Orders where the result changed (' + changedOrders.length + ')</h2>' +
    '<div class="changedlist">' + changedHtml + '</div></section></div>' +
    '<div class="devstrip"><b>Developer:</b> <code>bid(state) -&gt; integer | null</code>' +
    '<span>exportDuelLogJson(duel)</span><span>importDuelLogJson(text)</span>' +
    '<button class="btn" id="cmp-dev">Open Developer page</button></div>';
  document.getElementById('cmp-run').addEventListener('click', () => {
    c.x = document.getElementById('cmp-x').value;
    c.y = document.getElementById('cmp-y').value;
    c.opponents = [0, 1, 2].map((i) => document.getElementById('cmp-opp-' + i).value);
    c.seeds = document.getElementById('cmp-seeds').value;
    renderVersionComparisonScreen(root);
  });
  document.getElementById('cmp-dev').addEventListener('click', () => showScreen('developer'));
}

export function engineSelfChecks() {
  const a = runDuel('self-check', botById('sprint'), botById('marge-v2'));
  const b = runDuel('self-check', botById('sprint'), botById('marge-v2'));
  const capacityOk = a.entries.every((e) => Object.values(e.capacityAfter).every((v) => v >= 0));
  const invalid = validateBid(3, { size: 1, ceiling: 20, cost: 3 }, 24);
  const overCeiling = validateBid(21, { size: 1, ceiling: 20, cost: 3 }, 24);
  const roundTrip = importDuelLogJson(exportDuelLogJson(a));
  return [
    ['Determinism: same seed twice, same hash', a.hash === b.hash, a.hash],
    ['Capacity never negative across 60 orders', capacityOk, 'min left ' + Math.min(...a.entries.flatMap((e) => Object.values(e.capacityAfter)))],
    ['Bid at cost rejected with reason', !invalid.valid, invalid.reason],
    ['Bid above ceiling rejected with reason', !overCeiling.valid, overCeiling.reason],
    ['Seat swap: Leg 2 Seat 1 is the other bot', a.entries[30].seat1Bot === a.botB, 'Leg1 Seat1=' + a.entries[0].seat1Bot + ', Leg2 Seat1=' + a.entries[30].seat1Bot],
    ['Export -> import round-trip reproduces hash', roundTrip.hash === a.hash, roundTrip.hash],
  ];
}

export function renderDeveloperScreen(root) {
  if (!state.arena.duel) state.arena.duel = runDuel(state.arena.seed, botById(state.arena.botA), botById(state.arena.botB));
  const checks = engineSelfChecks().map(([name, ok, detail]) =>
    '<tr><td class="left">' + esc(name) + '</td><td class="' + (ok ? 'pos' : 'neg') + '">' +
    (ok ? 'PASS' : 'FAIL') + '</td><td class="left">' + esc(detail) + '</td></tr>').join('');
  root.innerHTML =
    '<div class="cols2"><section class="card"><h2 class="paneltitle">Bot interface</h2>' +
    '<pre class="code">// A bot is a plain object. bid(state) returns\n' +
    '// one hidden integer bid, or null to pass.\n' +
    'export const myBot = {\n' +
    '  id: "my-bot", name: "MyBot", version: "v1",\n' +
    '  colour: "#ffb02e", blurb: "What it does.",\n' +
    '  bid(state) {\n' +
    '    // state.order { size, ceiling, cost }\n' +
    '    // state.myCapacity, state.myScore\n' +
    '    // state.seat (1 wins ties), state.leg\n' +
    '    // state.ordersLeftInLeg, state.history\n' +
    '    // state.random() - seeded, replay-safe\n' +
    '    return state.order.cost + 2;\n' +
    '  },\n' +
    '};</pre>' +
    '<p class="note">Add the object to BUILTIN_BOTS in game/src/builtin-bots.js and it appears in the ' +
    'arena, leaderboard and version comparison. Valid bid: above cost (3/unit), not above ceiling, ' +
    'enough capacity. Lowest valid bid wins; equal bids go to Seat 1.</p>' +
    '<h2 class="paneltitle">Engine self-checks (run live)</h2>' +
    '<table><tr><th class="left">Check</th><th>Result</th><th class="left">Detail</th></tr>' + checks + '</table></section>' +
    '<section class="card"><h2 class="paneltitle">Duel-log JSON export / import</h2>' +
    '<p class="note">Export the current arena duel (' + esc(state.arena.duel.seed) + ', hash ' +
    esc(state.arena.duel.hash) + '), or paste a log and import it into Replay. Import recomputes ' +
    'the hash from the 60 entries and refuses a tampered log.</p>' +
    '<div class="controls"><button class="btn primary" id="dev-export">Export arena duel log</button>' +
    '<button class="btn" id="dev-download">Download JSON</button>' +
    '<button class="btn" id="dev-import">Import into Replay</button></div>' +
    '<textarea id="dev-json" placeholder="Duel-log JSON appears here on export; paste a log here to import."></textarea>' +
    '<div class="status" id="dev-status"></div></section></div>';
  const area = document.getElementById('dev-json');
  const status = document.getElementById('dev-status');
  document.getElementById('dev-export').addEventListener('click', () => {
    area.value = exportDuelLogJson(state.arena.duel);
    status.textContent = 'Exported ' + state.arena.duel.entries.length + ' orders, hash ' + state.arena.duel.hash + '.';
  });
  document.getElementById('dev-download').addEventListener('click', () => {
    if (!area.value) area.value = exportDuelLogJson(state.arena.duel);
    const blob = new Blob([area.value], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'botarena-duel-' + state.arena.duel.seed + '.json';
    link.click();
    URL.revokeObjectURL(link.href);
  });
  document.getElementById('dev-import').addEventListener('click', () => {
    try {
      const log = importDuelLogJson(area.value);
      state.replay = {
        botA: log.botA, botB: log.botB, seed: log.seed, cursor: 60, imported: true,
        duel: { ...log, legScores: [sumLeg(log, 1), sumLeg(log, 2)] },
      };
      status.textContent = 'Imported and hash-verified: ' + log.hash + '. Opening Replay.';
      showScreen('replay');
    } catch (err) {
      status.textContent = 'Import refused: ' + err.message;
    }
  });
}

function sumLeg(log, leg) {
  const totals = { [log.botA]: 0, [log.botB]: 0 };
  for (const entry of log.entries) if (entry.leg === leg && entry.winner) totals[entry.winner] += entry.margin;
  return totals;
}

const RENDERERS = {
  arena: renderArenaScreen,
  replay: renderReplayScreen,
  leaderboard: renderLeaderboardScreen,
  compare: renderVersionComparisonScreen,
  developer: renderDeveloperScreen,
};

export function showScreen(name) {
  state.screen = name;
  document.querySelectorAll('#tabs button').forEach((button) =>
    button.classList.toggle('active', button.dataset.screen === name));
  const root = document.getElementById('app');
  root.innerHTML = '<section class="screen active" id="screen-' + name + '"></section>';
  RENDERERS[name](document.getElementById('screen-' + name));
}

document.querySelectorAll('#tabs button').forEach((button) =>
  button.addEventListener('click', () => showScreen(button.dataset.screen)));
showScreen(RENDERERS[state.screen] ? state.screen : 'arena');
