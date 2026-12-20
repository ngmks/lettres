// Web Worker : l'ordinateur réfléchit sans bloquer l'interface
import { loadDawg } from './dawg.js';
import { chooseAction } from './ai.js';

let dawgP = null;

self.onmessage = async ev => {
  const { id, kind, url, board, rack, bagCount, level } = ev.data;
  try {
    if (!dawgP) dawgP = loadDawg(url);
    const dawg = await dawgP;
    if (kind === 'choose') {
      const act = chooseAction({ board, rack, bagCount, level, dawg });
      self.postMessage({ id, ok: true, act });
    } else if (kind === 'warm') {
      self.postMessage({ id, ok: true });
    }
  } catch (e) {
    self.postMessage({ id, ok: false, error: String(e && e.message || e) });
  }
};
