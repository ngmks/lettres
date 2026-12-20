// Lecture du DAWG binaire produit par tools/build-dawg.mjs
export const ROOT = 1;

export class Dawg {
  constructor(buffer) {
    this.d = buffer instanceof Uint32Array ? buffer : new Uint32Array(buffer);
  }
  // index de l'arête portant la lettre l (1..26) depuis le nœud n, ou -1
  edge(n, l) {
    if (!n) return -1;
    const d = this.d;
    for (let i = n; ; i++) {
      const e = d[i];
      if ((e & 31) === l) return i;
      if (e & 64) return -1;
    }
  }
  static letter(e) { return e & 31; }
  static isFinal(e) { return (e & 32) !== 0; }
  static child(e) { return e >>> 7; }

  has(word) {
    let n = ROOT;
    const w = word.toUpperCase();
    if (w.length < 2) return false;
    for (let k = 0; k < w.length; k++) {
      const i = this.edge(n, w.charCodeAt(k) - 64);
      if (i < 0) return false;
      const e = this.d[i];
      if (k === w.length - 1) return Dawg.isFinal(e);
      n = Dawg.child(e);
    }
    return false;
  }

  // énumère tous les mots (utile pour les tests)
  *words(n = ROOT, prefix = '') {
    if (!n) return;
    const d = this.d;
    for (let i = n; ; i++) {
      const e = d[i];
      const w = prefix + String.fromCharCode(64 + (e & 31));
      if (e & 32) yield w;
      yield* this.words(e >>> 7, w);
      if (e & 64) break;
    }
  }
}

export async function loadDawg(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Dictionnaire introuvable (' + res.status + ')');
  return new Dawg(await res.arrayBuffer());
}
