import fs from 'node:fs';
import { Dawg } from '../js/dawg.js';
import { generateMoves, chooseAction } from '../js/ai.js';
import { createGame, applyAction } from '../js/game.js';
import { emptyBoard, evaluatePlacement } from '../js/rules.js';
const dawg = new Dawg(new Uint32Array(fs.readFileSync('data/ods8.dawg').buffer.slice(0)));
let seed = 12345; const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

// 1) complétude au premier coup
const words = [...dawg.words()].filter(w => w.length <= 7);
for (const rack of [['A','E','R','S','T','I','N'], ['Q','?','E','Z','A','L','U'], ['?','?','A','B','C','D','E']]) {
  let expected = 0;
  for (const w of words) {
    const c = {}; rack.forEach(l => c[l] = (c[l]||0)+1);
    let ok = true; for (const ch of w) { if (c[ch]) c[ch]--; else if (c['?']) c['?']--; else { ok = false; break; } }
    if (ok) expected += w.length * 2;
  }
  const t = Date.now(); const got = generateMoves(emptyBoard(), rack, dawg).length;
  console.log('premier coup', rack.join(''), { expected, got, ms: Date.now() - t });
}

// 2) parties IA contre IA : chaque coup doit être valide pour le dictionnaire
let maxMs = 0, totalMoves = 0;
for (let g = 0; g < 12; g++) {
  const L1 = 1 + (g % 4), L2 = 1 + ((g + 2) % 4);
  const game = createGame([{ name: 'A', kind: 'ai', level: L1 }, { name: 'B', kind: 'ai', level: L2 }], rand);
  let guard = 0;
  while (!game.over && guard++ < 200) {
    const p = game.turn;
    const t = Date.now();
    const act = chooseAction({ board: game.board, rack: game.racks[p], bagCount: game.bag.length, level: game.players[p].level, dawg, rand });
    maxMs = Math.max(maxMs, Date.now() - t);
    const action = act.type === 'play' ? { type: 'play', placements: act.move.placements } : act;
    const res = applyAction(game, p, action, dawg, rand);
    if (!res.ok) { console.log('ERREUR', res, act); process.exit(1); }
    totalMoves++;
  }
  const tiles = game.board.filter(Boolean).length;
  console.log(`partie ${g} niv ${L1} vs ${L2}: ${game.scores.join(' - ')} (${game.history.length} tours, ${tiles} lettres, sac ${game.bag.length}, fin ${JSON.stringify(game.end.adj)})`);
}
console.log({ totalMoves, maxMs });
