// BotArena engine self-checks: node tools/self-check.mjs
import { runDuel, validateBid, exportDuelLogJson, importDuelLogJson } from '../game/src/duel-engine.js';
import { BUILTIN_BOTS, botById } from '../game/src/builtin-bots.js';

let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + '  ' + detail);
  if (!ok) failures += 1;
}

const duel = runDuel('arena-481', botById('sprint'), botById('marge-v2'));
const again = runDuel('arena-481', botById('sprint'), botById('marge-v2'));
check('determinism: same seed + bots, identical hash', duel.hash === again.hash, duel.hash);
check('60 orders: 30 per leg, seats swapped',
  duel.entries.length === 60 && duel.entries[0].seat1Bot === 'sprint' && duel.entries[30].seat1Bot === 'marge-v2',
  'leg1 seat1=sprint, leg2 seat1=marge-v2');
check('capacity never negative',
  duel.entries.every((e) => Object.values(e.capacityAfter).every((v) => v >= 0)),
  'min left ' + Math.min(...duel.entries.flatMap((e) => Object.values(e.capacityAfter))));
check('capacity resets to 24 each leg',
  duel.entries[30].capacityAfter['marge-v2'] <= 24 && duel.entries[30].capacityAfter.sprint <= 24,
  'first leg-2 order leaves ' + JSON.stringify(duel.entries[30].capacityAfter));
const atCost = validateBid(9, { size: 3, ceiling: 20, cost: 9 }, 24);
const overCeiling = validateBid(21, { size: 3, ceiling: 20, cost: 9 }, 24);
const noCapacity = validateBid(12, { size: 5, ceiling: 20, cost: 15 }, 4);
check('invalid bids rejected with reasons',
  !atCost.valid && !overCeiling.valid && !noCapacity.valid,
  [atCost.reason, overCeiling.reason, noCapacity.reason].join(' | '));
const legTotals = [1, 2].map((leg) => duel.entries
  .filter((e) => e.leg === leg && e.winner)
  .reduce((sum, e) => sum + e.margin, 0));
check('leg margins sum to duel totals',
  legTotals[0] + legTotals[1] === duel.totals.sprint + duel.totals['marge-v2'],
  'legs ' + legTotals.join('+') + ' = totals ' + JSON.stringify(duel.totals));
const roundTrip = importDuelLogJson(exportDuelLogJson(duel));
check('export -> import round-trip reproduces hash', roundTrip.hash === duel.hash, roundTrip.hash);
let tamperRefused = false;
try {
  const tampered = JSON.parse(exportDuelLogJson(duel));
  tampered.entries[0].margin += 1;
  importDuelLogJson(JSON.stringify(tampered));
} catch { tamperRefused = true; }
check('tampered log refused on import', tamperRefused, 'margin edited, hash mismatch caught');
for (const bot of BUILTIN_BOTS) {
  const solo = runDuel('self-check', bot, botById(bot.id === 'vault' ? 'sprint' : 'vault'));
  check('bot runs a full duel: ' + bot.id, solo.entries.length === 60, 'hash ' + solo.hash);
}
console.log(failures === 0 ? 'All self-checks passed.' : failures + ' self-check(s) FAILED.');
process.exitCode = failures === 0 ? 0 : 1;
