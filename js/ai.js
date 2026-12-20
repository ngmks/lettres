// Générateur de coups (algorithme d'Appel & Jacobson sur DAWG) et choix selon le niveau
import { Dawg, ROOT } from './dawg.js';
import { N, CENTER, evaluatePlacement, RACK_SIZE } from './rules.js';

const ALL = (1 << 26) - 1;
const BLANK = 26;

/** Tous les coups légaux pour un chevalet (tableau de lettres, '?' = joker). */
export function generateMoves(board, rack, dawg) {
  const counts = new Array(27).fill(0);
  for (const l of rack) counts[l === '?' ? BLANK : l.charCodeAt(0) - 65]++;
  const d = dawg.d;
  const moves = [];
  const seen = new Set();
  const boardEmpty = board.every(x => !x);

  for (const dir of [0, 1]) {
    const idx = (r, c) => (dir === 0 ? r * N + c : c * N + r);
    const get = (r, c) => board[idx(r, c)];
    const code = ch => ch.toUpperCase().charCodeAt(0) - 64; // 1..26

    // contrôles croisés : lettres autorisées sur chaque case vide (mot perpendiculaire)
    const cross = new Int32Array(N * N).fill(ALL);
    const anchor = new Uint8Array(N * N);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (get(r, c)) continue;
      const up = r > 0 && get(r - 1, c), down = r < N - 1 && get(r + 1, c);
      const left = c > 0 && get(r, c - 1), right = c < N - 1 && get(r, c + 1);
      if (up || down || left || right) anchor[r * N + c] = 1;
      if (!up && !down) continue;
      let s = r; while (s > 0 && get(s - 1, c)) s--;
      let node = ROOT, okPrefix = true;
      for (let k = s; k < r; k++) {
        const e = dawg.edge(node, code(get(k, c)));
        if (e < 0) { okPrefix = false; break; }
        node = Dawg.child(d[e]);
      }
      let mask = 0;
      if (okPrefix && node) {
        for (let i = node; ; i++) {
          const e = d[i];
          // suffixe sous la case
          let ok;
          let k = r + 1;
          if (k >= N || !get(k, c)) ok = (e & 32) !== 0;
          else {
            let n2 = e >>> 7, last = 0; ok = !!n2;
            while (ok && k < N && get(k, c)) {
              const f = dawg.edge(n2, code(get(k, c)));
              if (f < 0) { ok = false; break; }
              last = d[f]; n2 = last >>> 7; k++;
            }
            if (ok) ok = (last & 32) !== 0;
          }
          if (ok) mask |= 1 << ((e & 31) - 1);
          if (e & 64) break;
        }
      }
      cross[r * N + c] = mask;
    }
    if (boardEmpty) { anchor.fill(0); anchor[7 * N + 7] = 1; }

    for (let r = 0; r < N; r++) {
      for (let a = 0; a < N; a++) {
        if (!anchor[r * N + a]) continue;
        const left = [];   // lettres posées à gauche de l'ancre : { l, b }
        const right = [];  // lettres posées à partir de l'ancre : { c, l, b }

        const record = () => {
          const pl = [];
          left.forEach((t, k) => pl.push({ i: idx(r, a - left.length + k), l: t.l, b: t.b }));
          right.forEach(t => pl.push({ i: idx(r, t.c), l: t.l, b: t.b }));
          const key = pl.map(p => p.i + (p.b ? p.l.toLowerCase() : p.l)).sort().join(',');
          if (seen.has(key)) return;
          seen.add(key);
          const ev = evaluatePlacement(board, pl, null);
          if (ev.ok) moves.push({ placements: pl, score: ev.score, words: ev.words, bingo: ev.bingo });
        };

        const extendRight = (node, isWord, c) => {
          if (c >= N || !get(r, c)) {
            if (isWord && c > a) record();
            if (c >= N || !node) return;
            const allowed = cross[r * N + c];
            for (let i = node; ; i++) {
              const e = d[i];
              const L = (e & 31) - 1;
              if (allowed & (1 << L)) {
                if (counts[L] > 0) {
                  counts[L]--; right.push({ c, l: String.fromCharCode(65 + L), b: false });
                  extendRight(e >>> 7, (e & 32) !== 0, c + 1);
                  right.pop(); counts[L]++;
                } else if (counts[BLANK] > 0) {
                  counts[BLANK]--; right.push({ c, l: String.fromCharCode(65 + L), b: true });
                  extendRight(e >>> 7, (e & 32) !== 0, c + 1);
                  right.pop(); counts[BLANK]++;
                }
              }
              if (e & 64) break;
            }
          } else {
            if (!node) return;
            const f = dawg.edge(node, code(get(r, c)));
            if (f >= 0) extendRight(d[f] >>> 7, (d[f] & 32) !== 0, c + 1);
          }
        };

        const leftPart = (node, limit) => {
          extendRight(node, false, a);
          if (limit <= 0 || !node) return;
          for (let i = node; ; i++) {
            const e = d[i];
            const L = (e & 31) - 1;
            let used = -1;
            if (counts[L] > 0) used = L; else if (counts[BLANK] > 0) used = BLANK;
            if (used >= 0) {
              counts[used]--; left.push({ l: String.fromCharCode(65 + L), b: used === BLANK });
              leftPart(e >>> 7, limit - 1);
              left.pop(); counts[used]++;
            }
            if (e & 64) break;
          }
        };

        if (a > 0 && get(r, a - 1)) {
          let s = a - 1; while (s > 0 && get(r, s - 1)) s--;
          let node = ROOT, ok = true;
          for (let c = s; c < a; c++) {
            const f = dawg.edge(node, code(get(r, c)));
            if (f < 0) { ok = false; break; }
            node = d[f] >>> 7;
          }
          if (ok && node) extendRight(node, false, a);
        } else {
          let limit = 0, c = a - 1;
          while (c >= 0 && !get(r, c) && !anchor[r * N + c]) { limit++; c--; }
          leftPart(ROOT, Math.min(limit, RACK_SIZE - 1));
        }
      }
    }
  }
  return moves;
}

// ——— Évaluation du reliquat (lettres gardées) pour le niveau Expert ———
const LEAVE = { '?': 24, S: 8, E: 3, R: 2, N: 1.5, T: 1.5, L: 1, A: 1, I: 0, D: 0, M: 0.5, C: 0.5, P: 0, O: -1, U: -1.5,
  G: -2, B: -2, F: -2, H: -1, V: -4, J: -2, Q: -7, K: -4, W: -6, X: 2, Y: -2, Z: 1 };
const VOWELS = new Set(['A', 'E', 'I', 'O', 'U', 'Y']);
export function leaveValue(leave) {
  if (!leave.length) return 0;
  let v = 0;
  const seen = {};
  let vow = 0, cons = 0;
  for (const l of leave) {
    v += LEAVE[l] ?? 0;
    seen[l] = (seen[l] || 0) + 1;
    if (seen[l] > 1 && l !== '?') v -= VOWELS.has(l) ? 4 : 3;
    if (VOWELS.has(l)) vow++; else if (l !== '?') cons++;
  }
  if (seen.Q && !seen.U) v -= 4;
  v -= Math.abs(vow - cons * 0.8) * 2;
  return v;
}
function leaveOf(rack, placements) {
  const r = rack.slice();
  for (const p of placements) { const k = r.indexOf(p.b ? '?' : p.l); if (k >= 0) r.splice(k, 1); }
  return r;
}

export const LEVELS = [
  { id: 1, name: 'Débutant' },
  { id: 2, name: 'Intermédiaire' },
  { id: 3, name: 'Confirmé' },
  { id: 4, name: 'Expert' },
];

/** Choisit l'action de l'ordinateur. */
export function chooseAction({ board, rack, bagCount, level, dawg, rand = Math.random }) {
  const moves = generateMoves(board, rack, dawg);
  const canExchange = bagCount >= RACK_SIZE;
  const exchangeOrPass = () => {
    if (!canExchange) return { type: 'pass' };
    // garde les meilleures lettres, échange le reste
    const sorted = rack.slice().sort((x, y) => (LEAVE[y] ?? 0) - (LEAVE[x] ?? 0));
    const keep = [];
    for (const l of sorted) if (keep.length < 3 && !keep.includes(l) && (LEAVE[l] ?? 0) > 0) keep.push(l);
    const letters = leaveOf(rack, keep.map(l => ({ l, b: l === '?' })));
    return { type: 'exchange', letters: letters.length ? letters : rack.slice() };
  };
  if (!moves.length) return exchangeOrPass();
  moves.sort((x, y) => y.score - x.score);
  const best = moves[0].score;
  const pick = list => list[Math.floor(rand() * list.length)];

  if (level <= 1) {
    let pool = moves.filter(m => m.placements.length <= 4 && m.words[0].w.length <= 6);
    if (!pool.length) pool = moves;
    const lo = Math.max(4, best * 0.2), hi = Math.max(8, best * 0.45);
    const band = pool.filter(m => m.score >= lo && m.score <= hi);
    return { type: 'play', move: pick(band.length ? band : pool.slice(Math.floor(pool.length / 2))) };
  }
  if (level === 2) {
    const band = moves.filter(m => m.score >= best * 0.5 && m.score <= best * 0.8);
    return { type: 'play', move: pick(band.length ? band : moves.slice(0, Math.max(1, Math.ceil(moves.length / 3)))) };
  }
  if (level === 3) {
    const r = rand();
    return { type: 'play', move: r < 0.7 ? moves[0] : moves[Math.min(moves.length - 1, r < 0.9 ? 1 : 2)] };
  }
  // Expert : score + valeur du reliquat (tant que le sac n'est pas vide)
  let top = moves[0], topEq = -Infinity;
  for (const m of moves) {
    const eq = m.score + (bagCount > 0 ? leaveValue(leaveOf(rack, m.placements)) : 0);
    if (eq > topEq) { topEq = eq; top = m; }
  }
  if (canExchange && top.score < 10 && leaveValue(rack) < -8) return exchangeOrPass();
  return { type: 'play', move: top };
}
