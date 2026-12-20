// Jeu en ligne pair-à-pair via PeerJS (serveur de signalisation public gratuit de PeerJS).
// L'hôte détient l'état de la partie ; l'invité envoie ses actions et reçoit sa vue.
const PREFIX = 'ngmks-lettres-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans I, O, 0, 1

let peerLibP = null;
function loadPeerLib() {
  if (window.Peer) return Promise.resolve(window.Peer);
  if (!peerLibP) peerLibP = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = new URL('./vendor-peerjs.min.js', import.meta.url).href;
    s.onload = () => res(window.Peer);
    s.onerror = () => rej(new Error('Impossible de charger PeerJS.'));
    document.head.appendChild(s);
  });
  return peerLibP;
}

export function randomCode(len = 5) {
  const a = new Uint32Array(len);
  crypto.getRandomValues(a);
  return [...a].map(x => ALPHABET[x % ALPHABET.length]).join('');
}
export const normalizeCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function friendly(err) {
  const t = err && err.type;
  if (t === 'peer-unavailable') return 'Partie introuvable : vérifiez le code ou que l’hôte a bien l’application ouverte.';
  if (t === 'unavailable-id') return 'Ce code est déjà utilisé.';
  if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'Connexion au serveur de mise en relation impossible. Vérifiez votre connexion Internet.';
  if (t === 'browser-incompatible') return 'Ce navigateur ne permet pas le jeu en ligne.';
  return (err && err.message) || 'Erreur réseau.';
}

/**
 * Hôte : ouvre un pair avec un code. handlers : onGuestMessage(msg), onGuestStatus(connected), onError(text)
 * Retourne { code, send(msg), close() }.
 */
export async function host(code, handlers) {
  const Peer = await loadPeerLib();
  let conn = null;
  let peer;
  let closed = false;
  const open = (attempt = 0) => new Promise((resolve, reject) => {
    peer = new Peer(PREFIX + code, { debug: 0 });
    peer.on('open', () => resolve());
    peer.on('error', err => {
      if (err.type === 'unavailable-id' && attempt < 6) {
        // l'ancien identifiant peut rester réservé quelques secondes après un rechargement
        try { peer.destroy(); } catch { /* */ }
        setTimeout(() => open(attempt + 1).then(resolve, reject), 2500);
        return;
      }
      if (err.type === 'peer-unavailable') return;
      handlers.onError?.(friendly(err));
      reject(err);
    });
    peer.on('disconnected', () => { if (!closed) setTimeout(() => { try { peer.reconnect(); } catch { /* */ } }, 1500); });
    peer.on('connection', c => {
      c.on('open', () => {
        if (conn && conn.open && conn !== c) { try { conn.close(); } catch { /* */ } }
        conn = c;
        handlers.onGuestStatus?.(true);
      });
      c.on('data', msg => { if (c === conn) handlers.onGuestMessage?.(msg); });
      c.on('close', () => { if (c === conn) { conn = null; handlers.onGuestStatus?.(false); } });
      c.on('error', () => { /* */ });
    });
  });
  await open();
  return {
    code,
    send(msg) { if (conn && conn.open) conn.send(msg); },
    get connected() { return !!(conn && conn.open); },
    close() { closed = true; try { conn?.close(); } catch { /* */ } try { peer.destroy(); } catch { /* */ } },
  };
}

/** Invité : se connecte au code. handlers : onHostMessage(msg), onStatus(connected), onError(text) */
export async function join(code, handlers) {
  const Peer = await loadPeerLib();
  const peer = new Peer({ debug: 0 });
  let conn = null, closed = false, retry = null, pending = null;
  await new Promise((resolve, reject) => {
    peer.on('open', resolve);
    peer.on('error', err => {
      if (pending) { const p = pending; pending = null; p(new Error(friendly(err))); return; }
      if (!conn) { reject(new Error(friendly(err))); return; }
      handlers.onError?.(friendly(err));
    });
  });
  peer.on('disconnected', () => { if (!closed) setTimeout(() => { try { peer.reconnect(); } catch { /* */ } }, 1500); });
  const connect = () => new Promise((resolve, reject) => {
    const c = peer.connect(PREFIX + code, { reliable: true });
    const timer = setTimeout(() => { pending = null; reject(new Error('L’hôte ne répond pas.')); }, 15000);
    pending = e => { clearTimeout(timer); reject(e); };
    c.on('open', () => {
      clearTimeout(timer);
      pending = null;
      conn = c;
      handlers.onStatus?.(true);
      resolve();
    });
    c.on('data', msg => handlers.onHostMessage?.(msg));
    c.on('close', () => {
      if (conn === c) { conn = null; handlers.onStatus?.(false); scheduleRetry(); }
    });
    c.on('error', () => { /* */ });
  });
  const scheduleRetry = () => {
    if (closed || retry) return;
    retry = setTimeout(async () => {
      retry = null;
      try { await connect(); } catch { scheduleRetry(); }
    }, 3000);
  };
  await connect();
  return {
    code,
    send(msg) { if (conn && conn.open) conn.send(msg); },
    get connected() { return !!(conn && conn.open); },
    close() { closed = true; clearTimeout(retry); try { conn?.close(); } catch { /* */ } try { peer.destroy(); } catch { /* */ } },
  };
}
