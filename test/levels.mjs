import fs from 'node:fs';
import { Dawg } from '../js/dawg.js';
import { chooseAction } from '../js/ai.js';
import { createGame, applyAction } from '../js/game.js';
const dawg = new Dawg(new Uint32Array(fs.readFileSync('data/ods8.dawg').buffer.slice(0)));
const pairs = [[1,2],[2,3],[3,4]];
for (const [a,b] of pairs) {
  let wins = [0,0], tot=[0,0]; const G = 20;
  for (let k=0;k<G;k++) {
    const g = createGame([{name:'a',kind:'ai',level:a},{name:'b',kind:'ai',level:b}]); g.turn = k%2;
    while (!g.over) { const p=g.turn; const act=chooseAction({board:g.board,rack:g.racks[p],bagCount:g.bag.length,level:g.players[p].level,dawg});
      const r=applyAction(g,p,act.type==='play'?{type:'play',placements:act.move.placements}:act,dawg); if(!r.ok) throw new Error(r.error); }
    tot[0]+=g.scores[0]; tot[1]+=g.scores[1]; if (g.scores[0]>g.scores[1]) wins[0]++; else if (g.scores[1]>g.scores[0]) wins[1]++;
  }
  console.log(`niveau ${a} vs ${b} : victoires ${wins.join('-')}, moyennes ${(tot[0]/G)|0} / ${(tot[1]/G)|0}`);
}
