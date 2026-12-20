// Construit un DAWG minimal (Daciuk et al.) à partir d'une liste de mots triés
// et l'encode en binaire compact : un Uint32 par arête.
//   bits 0-4  : lettre (1 = A ... 26 = Z)
//   bit 5     : fin de mot (le nœud atteint termine un mot)
//   bit 6     : dernière arête de la liste
//   bits 7-31 : index de la première arête du nœud enfant (0 = pas d'enfant)
// L'index 0 est réservé ; les arêtes de la racine commencent à l'index 1.
//
// Usage : node tools/build-dawg.mjs liste.txt data/ods8.dawg [longueurMax]
import fs from 'node:fs';

const [, , src, dst, maxLenArg] = process.argv;
const MAXLEN = Number(maxLenArg || 15);

const words = [...new Set(
  fs.readFileSync(src, 'utf8').split(/\r?\n/).map(w => w.trim().toUpperCase())
    .filter(w => /^[A-Z]{2,}$/.test(w) && w.length <= MAXLEN)
)].sort();

class Node {
  constructor() { this.final = false; this.edges = new Map(); this.id = -1; }
  key() {
    let k = this.final ? '1' : '0';
    for (const [c, n] of [...this.edges].sort()) k += c + n.id + ',';
    return k;
  }
}

let nextId = 0;
const register = new Map();
const root = new Node();
let prev = '';

function minimize(node) {
  // remplace le dernier enfant par un équivalent déjà enregistré
  const last = [...node.edges.keys()].sort().pop();
  if (last === undefined) return;
  const child = node.edges.get(last);
  if (child.edges.size) minimize(child);
  const k = child.key();
  const found = register.get(k);
  if (found) node.edges.set(last, found);
  else { child.id = nextId++; register.set(k, child); }
}

function minimizeFrom(node, depth, word) {
  // minimise le chemin du mot précédent au-delà du préfixe commun
  const path = [node];
  let n = node;
  for (let i = 0; i < word.length; i++) { n = n.edges.get(word[i]); path.push(n); }
  for (let i = path.length - 2; i >= depth; i--) {
    const parent = path[i], c = word[i];
    const child = parent.edges.get(c);
    const k = child.key();
    const found = register.get(k);
    if (found) parent.edges.set(c, found);
    else { child.id = nextId++; register.set(k, child); }
  }
}

for (const w of words) {
  let p = 0;
  while (p < w.length && p < prev.length && w[p] === prev[p]) p++;
  if (prev) minimizeFrom(root, p, prev);
  let n = root;
  for (let i = 0; i < p; i++) n = n.edges.get(w[i]);
  for (let i = p; i < w.length; i++) { const m = new Node(); n.edges.set(w[i], m); n = m; }
  n.final = true;
  prev = w;
}
minimizeFrom(root, 0, prev);

// Sérialisation : chaque nœud avec arêtes reçoit un bloc contigu
const offset = new Map();
const order = [];
let size = 1;
const queue = [root];
offset.set(root, 1); size += root.edges.size; order.push(root);
while (queue.length) {
  const n = queue.shift();
  for (const c of [...n.edges.keys()].sort()) {
    const ch = n.edges.get(c);
    if (ch.edges.size && !offset.has(ch)) {
      offset.set(ch, size); size += ch.edges.size; order.push(ch); queue.push(ch);
    }
  }
}
const out = new Uint32Array(size);
for (const n of order) {
  let i = offset.get(n);
  const keys = [...n.edges.keys()].sort();
  keys.forEach((c, j) => {
    const ch = n.edges.get(c);
    let v = (c.charCodeAt(0) - 64);
    if (ch.final) v |= 1 << 5;
    if (j === keys.length - 1) v |= 1 << 6;
    v += (ch.edges.size ? offset.get(ch) : 0) * 128;
    out[i++] = v >>> 0;
  });
}
fs.writeFileSync(dst, Buffer.from(out.buffer));
console.log(`${words.length} mots, ${order.length} nœuds, ${size} arêtes, ${(size * 4 / 1024).toFixed(0)} Ko`);
