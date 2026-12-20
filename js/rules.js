// Règles du jeu de lettres (version francophone) — module partagé UI / IA / tests
export const N = 15;
export const CENTER = 7 * N + 7;
export const RACK_SIZE = 7;
export const BINGO = 50; // « scrabble » : les 7 lettres posées

// Répartition francophone : 102 jetons dont 2 jokers (« ? »)
export const DISTRIBUTION = {
  A: [9, 1], B: [2, 3], C: [2, 3], D: [3, 2], E: [15, 1], F: [2, 4], G: [2, 2],
  H: [2, 4], I: [8, 1], J: [1, 8], K: [1, 10], L: [5, 1], M: [3, 2], N: [6, 1],
  O: [6, 1], P: [2, 3], Q: [1, 8], R: [6, 1], S: [6, 1], T: [6, 1], U: [6, 1],
  V: [2, 4], W: [1, 10], X: [1, 10], Y: [1, 10], Z: [1, 10], '?': [2, 0],
};
export const VALUE = Object.fromEntries(Object.entries(DISTRIBUTION).map(([k, v]) => [k, v[1]]));

// Cases bonus : MT mot triple, MD mot double, LT lettre triple, LD lettre double
export const PREMIUM = (() => {
  const p = new Array(N * N).fill('');
  const set = (t, list) => list.forEach(([r, c]) => { p[r * N + c] = t; });
  set('MT', [[0, 0], [0, 7], [0, 14], [7, 0], [7, 14], [14, 0], [14, 7], [14, 14]]);
  const md = [[7, 7]];
  for (const i of [1, 2, 3, 4, 10, 11, 12, 13]) md.push([i, i], [i, 14 - i]);
  set('MD', md);
  set('LT', [[1, 5], [1, 9], [5, 1], [5, 5], [5, 9], [5, 13], [9, 1], [9, 5], [9, 9], [9, 13], [13, 5], [13, 9]]);
  set('LD', [[0, 3], [0, 11], [2, 6], [2, 8], [3, 0], [3, 7], [3, 14], [6, 2], [6, 6], [6, 8], [6, 12],
    [7, 3], [7, 11], [8, 2], [8, 6], [8, 8], [8, 12], [11, 0], [11, 7], [11, 14], [12, 6], [12, 8], [14, 3], [14, 11]]);
  return p;
})();

export function newBag(rand = Math.random) {
  const bag = [];
  for (const [l, [n]] of Object.entries(DISTRIBUTION)) for (let i = 0; i < n; i++) bag.push(l);
  shuffle(bag, rand);
  return bag;
}
export function shuffle(a, rand = Math.random) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Plateau : tableau de 225 chaînes. '' = vide, 'A' = lettre, 'a' = joker joué comme A.
export const emptyBoard = () => new Array(N * N).fill('');
export const tileValue = ch => (ch && ch === ch.toUpperCase() ? VALUE[ch] : 0);

/**
 * Évalue une pose. placements : [{ i: index, l: 'A'..'Z', b: true si joker }]
 * dict : objet avec has(mot), ou null pour ne pas vérifier les mots (IA).
 * Retourne { ok, error?, words: [{ w, s }], score, bingo }.
 */
export function evaluatePlacement(board, placements, dict) {
  const fail = error => ({ ok: false, error, words: [], score: 0 });
  if (!placements.length) return fail('Posez au moins une lettre.');
  const placed = new Map();
  for (const p of placements) {
    if (p.i < 0 || p.i >= N * N) return fail('Case invalide.');
    if (board[p.i] || placed.has(p.i)) return fail('Case déjà occupée.');
    placed.set(p.i, p.b ? p.l.toLowerCase() : p.l.toUpperCase());
  }
  const at = i => placed.get(i) || board[i];
  const rows = new Set(placements.map(p => Math.floor(p.i / N)));
  const cols = new Set(placements.map(p => p.i % N));
  let dir; // 0 horizontal, 1 vertical
  if (rows.size === 1 && cols.size === 1) dir = -1;
  else if (rows.size === 1) dir = 0;
  else if (cols.size === 1) dir = 1;
  else return fail('Les lettres doivent être alignées.');

  const boardEmpty = board.every(x => !x);
  if (boardEmpty && !placed.has(CENTER)) return fail('Le premier mot doit passer par la case centrale ★.');

  // continuité dans la direction principale
  if (dir !== -1) {
    const idx = placements.map(p => p.i).sort((a, b) => a - b);
    const step = dir === 0 ? 1 : N;
    for (let i = idx[0]; i <= idx[idx.length - 1]; i += step) if (!at(i)) return fail('Les lettres doivent former un seul mot sans trou.');
  }

  const wordAt = (start, d) => {
    // d : 0 horizontal, 1 vertical. Renvoie la liste des index du mot contenant start
    const r = Math.floor(start / N), c = start % N;
    const step = d === 0 ? 1 : N;
    let s = start;
    while (true) {
      const rr = Math.floor((s - step) / N), cc = (s - step) % N;
      if (s - step < 0 || (d === 0 && rr !== r) || (d === 1 && cc !== c) || !at(s - step)) break;
      s -= step;
    }
    const cells = [];
    for (let i = s; i < N * N; i += step) {
      if (d === 0 && Math.floor(i / N) !== r) break;
      if (!at(i)) break;
      cells.push(i);
    }
    return cells;
  };
  const scoreWord = cells => {
    let sum = 0, mult = 1;
    for (const i of cells) {
      const ch = at(i);
      let v = tileValue(ch);
      if (placed.has(i)) {
        const pr = PREMIUM[i];
        if (pr === 'LD') v *= 2; else if (pr === 'LT') v *= 3;
        else if (pr === 'MD') mult *= 2; else if (pr === 'MT') mult *= 3;
      }
      sum += v;
    }
    return sum * mult;
  };

  const found = [];
  const first = placements[0].i;
  const mainDirs = dir === -1 ? [0, 1] : [dir];
  for (const d of mainDirs) {
    const cells = wordAt(first, d);
    if (cells.length >= 2) found.push(cells);
  }
  if (dir !== -1) {
    const cross = 1 - dir;
    for (const p of placements) {
      const cells = wordAt(p.i, cross);
      if (cells.length >= 2) found.push(cells);
    }
  }
  if (!found.length) return fail('Il faut former un mot d’au moins 2 lettres.');

  if (!boardEmpty) {
    const touches = found.some(cells => cells.some(i => !placed.has(i)));
    if (!touches) return fail('Le mot doit toucher une lettre déjà posée.');
  }

  const words = found.map(cells => ({ w: cells.map(i => at(i).toUpperCase()).join(''), s: scoreWord(cells) }));
  if (dict) {
    const bad = words.filter(x => !dict.has(x.w)).map(x => x.w);
    if (bad.length) return { ok: false, error: (bad.length > 1 ? 'Mots refusés : ' : 'Mot refusé : ') + bad.join(', '), words, score: 0, invalid: bad };
  }
  const bingo = placements.length === RACK_SIZE;
  const score = words.reduce((a, x) => a + x.s, 0) + (bingo ? BINGO : 0);
  return { ok: true, words, score, bingo };
}

export const rackValue = rack => rack.reduce((a, l) => a + (VALUE[l] || 0), 0);
