// État de partie et application des actions (autorité : appareil local ou hôte en ligne)
import { emptyBoard, newBag, evaluatePlacement, rackValue, RACK_SIZE, shuffle } from './rules.js';

export const MAX_SCORELESS = 6; // 6 tours consécutifs sans point (3 par joueur) → fin

export function createGame(players, rand = Math.random) {
  const bag = newBag(rand);
  const racks = players.map(() => bag.splice(0, RACK_SIZE));
  return {
    v: 1,
    board: emptyBoard(),
    bag,
    racks,
    scores: players.map(() => 0),
    players, // [{ name, kind: 'human'|'ai'|'remote', level? }]
    turn: 0,
    scoreless: 0,
    history: [],
    last: [],
    over: false,
    end: null,
    started: Date.now(),
  };
}

function removeFromRack(rack, letters) {
  const r = rack.slice();
  for (const l of letters) {
    const k = r.indexOf(l);
    if (k < 0) return null;
    r.splice(k, 1);
  }
  return r;
}

/** Applique une action du joueur p. Retourne { ok, error?, entry? } et modifie g. */
export function applyAction(g, p, action, dict, rand = Math.random) {
  if (g.over) return { ok: false, error: 'La partie est terminée.' };
  if (p !== g.turn) return { ok: false, error: 'Ce n’est pas votre tour.' };
  const rack = g.racks[p];
  let entry;

  if (action.type === 'play') {
    const pl = action.placements.map(x => ({ i: x.i | 0, l: String(x.l).toUpperCase(), b: !!x.b }));
    const rest = removeFromRack(rack, pl.map(x => (x.b ? '?' : x.l)));
    if (!rest) return { ok: false, error: 'Ces lettres ne sont pas sur votre chevalet.' };
    const ev = evaluatePlacement(g.board, pl, dict);
    if (!ev.ok) return { ok: false, error: ev.error, invalid: ev.invalid };
    for (const x of pl) g.board[x.i] = x.b ? x.l.toLowerCase() : x.l;
    g.racks[p] = rest.concat(g.bag.splice(0, RACK_SIZE - rest.length));
    g.scores[p] += ev.score;
    g.scoreless = 0;
    g.last = pl.map(x => x.i);
    entry = { p, type: 'play', words: ev.words, score: ev.score, bingo: ev.bingo };
  } else if (action.type === 'exchange') {
    const letters = action.letters || [];
    if (!letters.length) return { ok: false, error: 'Choisissez les lettres à échanger.' };
    if (g.bag.length < RACK_SIZE) return { ok: false, error: 'Échange impossible : moins de 7 lettres dans le sac.' };
    const rest = removeFromRack(rack, letters);
    if (!rest) return { ok: false, error: 'Ces lettres ne sont pas sur votre chevalet.' };
    const drawn = g.bag.splice(0, letters.length);
    g.bag.push(...letters);
    shuffle(g.bag, rand);
    g.racks[p] = rest.concat(drawn);
    g.scoreless++;
    g.last = [];
    entry = { p, type: 'exchange', count: letters.length, score: 0 };
  } else if (action.type === 'pass') {
    g.scoreless++;
    g.last = [];
    entry = { p, type: 'pass', score: 0 };
  } else return { ok: false, error: 'Action inconnue.' };

  g.history.push(entry);
  const n = g.players.length;
  if (action.type === 'play' && g.racks[p].length === 0 && g.bag.length === 0) finish(g, p);
  else if (g.scoreless >= MAX_SCORELESS) finish(g, -1);
  else g.turn = (g.turn + 1) % n;
  return { ok: true, entry };
}

function finish(g, outPlayer) {
  const adj = g.racks.map(r => -rackValue(r));
  if (outPlayer >= 0) adj[outPlayer] = adj.reduce((a, v, i) => (i === outPlayer ? a : a - v), 0);
  adj.forEach((v, i) => { g.scores[i] += v; });
  const best = Math.max(...g.scores);
  const winners = g.scores.map((s, i) => (s === best ? i : -1)).filter(i => i >= 0);
  g.over = true;
  g.end = { outPlayer, adj, winners, rackLeft: g.racks.map(r => r.slice()) };
}

export function resign(g, p) {
  if (g.over) return;
  g.over = true;
  const w = g.players.map((_, i) => i).filter(i => i !== p);
  g.end = { resigned: p, adj: g.players.map(() => 0), winners: w, rackLeft: g.racks.map(r => r.slice()) };
}

/** Vue d'une partie pour le joueur `me` (chevalet adverse caché sauf en fin de partie). */
export function viewFor(g, me) {
  return {
    v: g.v,
    me,
    board: g.board.slice(),
    rack: g.racks[me].slice(),
    rackCounts: g.racks.map(r => r.length),
    bagCount: g.bag.length,
    scores: g.scores.slice(),
    players: g.players.map(p => ({ name: p.name, kind: p.kind, level: p.level })),
    turn: g.turn,
    scoreless: g.scoreless,
    history: g.history.slice(-60),
    last: g.last.slice(),
    over: g.over,
    end: g.end,
    canExchange: g.bag.length >= RACK_SIZE,
  };
}
