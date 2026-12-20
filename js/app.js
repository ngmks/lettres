// Interface du jeu Lettres
import { loadDawg } from './dawg.js';
import { N, CENTER, PREMIUM, VALUE, evaluatePlacement, RACK_SIZE } from './rules.js';
import { createGame, applyAction, viewFor, resign } from './game.js';
import { LEVELS } from './ai.js';
import * as net from './net.js';

// À chaque mise à jour du site, incrémenter APP_VERSION ici, VERSION dans sw.js et version.json.
export const APP_VERSION = '3 · 20/12/2026';
const VER_NUM = +APP_VERSION.split(' ')[0];

const DICT_URL = new URL('../data/ods8.dawg', import.meta.url).href;
const LS = { name: 'lettres.name', level: 'lettres.level', save: 'lettres.save', guest: 'lettres.guest' };
const LEVEL_TXT = { 1: 'Mots courts, joue tranquille', 2: 'Bons coups, sans plus', 3: 'Cherche le meilleur score', 4: 'Score + gestion du tirage' };
const $ = id => document.getElementById(id);
const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
};

// ——— État ———
let dawg = null;
const dawgReady = loadDawg(DICT_URL).then(d => (dawg = d)).catch(e => { toast('Dictionnaire indisponible : ' + e.message, true); });
let S = null; // session : { mode: 'ai'|'host'|'guest', game?, me, view, link?, code? }
let rack = [];   // chevalet affiché : [{ id, l }]
let placed = new Map(); // index case → { id, l (lettre jouée), b }
let selected = null;    // id de jeton sélectionné
let badCells = new Set();
let busy = false;
let uid = 0;

// ——— IA (Web Worker) ———
let worker = null, reqId = 0;
const pendingReq = new Map();
function ai(msg) {
  if (!worker) {
    worker = new Worker(new URL('./ai-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = e => { const p = pendingReq.get(e.data.id); if (p) { pendingReq.delete(e.data.id); e.data.ok ? p.res(e.data) : p.rej(new Error(e.data.error)); } };
  }
  const id = ++reqId;
  return new Promise((res, rej) => { pendingReq.set(id, { res, rej }); worker.postMessage({ ...msg, id, url: DICT_URL }); });
}

// ——— Écrans ———
function show(id) { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id)); }

let toastTimer;
function toast(text, err = false, ms = 2600) {
  const t = $('toast');
  t.textContent = text; t.classList.toggle('err', err); t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

function modal(title, body, buttons = [], { dismiss = true } = {}) {
  $('modalTitle').textContent = title;
  const b = $('modalBody'); b.innerHTML = '';
  if (typeof body === 'string') b.innerHTML = body; else if (body) b.appendChild(body);
  const bb = $('modalButtons'); bb.innerHTML = '';
  for (const btn of buttons) {
    const el = document.createElement('button');
    el.className = 'btn ' + (btn.cls || '');
    el.textContent = btn.label;
    el.onclick = () => { if (btn.keep !== true) closeModal(); btn.onClick?.(); };
    bb.appendChild(el);
  }
  const m = $('modal');
  m.onclick = e => { if (dismiss && e.target === m) closeModal(); };
  m.classList.remove('hidden');
}
function closeModal() { $('modal').classList.add('hidden'); }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ——— Accueil ———
const playerName = () => ($('playerName').value.trim() || 'Joueur').slice(0, 16);
let chosenLevel = store.get(LS.level, 2);
function initHome() {
  $('playerName').value = store.get(LS.name, '');
  $('playerName').onchange = () => store.set(LS.name, $('playerName').value.trim());
  const box = $('levels');
  box.innerHTML = '';
  for (const lv of LEVELS) {
    const b = document.createElement('button');
    b.className = 'level'; b.setAttribute('role', 'radio');
    b.innerHTML = `<b>${lv.name}</b><span>${LEVEL_TXT[lv.id]}</span>`;
    b.setAttribute('aria-checked', String(lv.id === chosenLevel));
    b.onclick = () => { chosenLevel = lv.id; store.set(LS.level, lv.id); box.querySelectorAll('.level').forEach((x, i) => x.setAttribute('aria-checked', String(LEVELS[i].id === lv.id))); };
    box.appendChild(b);
  }
  refreshResume();
  $('btnVsAi').onclick = () => startAi();
  $('btnHost').onclick = () => startHost();
  $('btnJoin').onclick = () => startGuest(net.normalizeCode($('joinCode').value));
  $('joinCode').onkeydown = e => { if (e.key === 'Enter') $('btnJoin').click(); };
  $('btnDict').onclick = dictTool;
  const params = new URLSearchParams(location.search);
  const c = net.normalizeCode(params.get('partie'));
  if (c) { $('joinCode').value = c; history.replaceState(null, '', location.pathname); }
}
function refreshResume() {
  const save = store.get(LS.save), g = store.get(LS.guest);
  const b = $('btnResume');
  if (save && !save.game.over) {
    b.textContent = save.mode === 'ai' ? 'Reprendre la partie contre l’ordinateur' : `Reprendre la partie en ligne (${save.code})`;
    b.onclick = () => resume(save);
    b.classList.remove('hidden');
  } else if (g && g.code) {
    b.textContent = `Revenir à la partie en ligne (${g.code})`;
    b.onclick = () => startGuest(g.code);
    b.classList.remove('hidden');
  } else b.classList.add('hidden');
}

// ——— Démarrage des modes ———
function randomStart(g) { g.turn = Math.random() < 0.5 ? 0 : 1; return g; }

async function startAi(level = chosenLevel) {
  store.set(LS.name, $('playerName').value.trim());
  store.del(LS.guest);
  const lvName = LEVELS.find(l => l.id === level).name;
  const g = randomStart(createGame([{ name: playerName(), kind: 'human' }, { name: 'Ordinateur · ' + lvName, kind: 'ai', level }]));
  enterGame({ mode: 'ai', game: g, me: 0 });
}

async function startHost(existing) {
  store.set(LS.name, $('playerName').value.trim());
  store.del(LS.guest);
  const code = existing?.code || net.randomCode();
  const g = existing?.game || randomStart(createGame([{ name: playerName(), kind: 'human' }, { name: 'Invité', kind: 'remote' }]));
  const sess = { mode: 'host', game: g, me: 0, code, guestOnline: false };
  enterGame(sess);
  setStatus('Ouverture de la partie…');
  try {
    sess.link = await net.host(code, {
      onGuestStatus(on) {
        sess.guestOnline = on;
        if (on) { closeModal(); toast(`${g.players[1].name} est connecté`); pushToGuest(); }
        else toast('L’adversaire s’est déconnecté', true);
        render();
      },
      onGuestMessage: msg => onGuestMessage(sess, msg),
      onError: t => toast(t, true, 4000),
    });
  } catch (e) {
    toast(e.message || 'Impossible de créer la partie en ligne', true, 5000);
    return;
  }
  if (S !== sess) { sess.link.close(); return; }
  render();
  if (!sess.guestOnline && !g.history.length) showInvite(code);
}

function showInvite(code) {
  const url = location.origin + location.pathname + '?partie=' + code;
  const body = `<p>Donne ce code à ton adversaire (onglet « Rejoindre ») :</p><div class="code-big">${code}</div><p class="hint">La partie commence dès qu’il est connecté. Garde l’application ouverte.</p>`;
  const buttons = [];
  if (navigator.share) buttons.push({ label: 'Partager le lien', cls: 'primary', keep: true, onClick: () => navigator.share({ title: 'Partie de Lettres', text: `Rejoins ma partie de Lettres, code ${code}`, url }).catch(() => {}) });
  else buttons.push({ label: 'Copier le lien', cls: 'primary', keep: true, onClick: () => navigator.clipboard?.writeText(url).then(() => toast('Lien copié')) });
  buttons.push({ label: 'Fermer', cls: 'ghost' });
  modal('En attente de l’adversaire', body, buttons);
}

function onGuestMessage(sess, msg) {
  const g = sess.game;
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'hello') {
    const name = String(msg.name || 'Invité').slice(0, 16);
    if (g.players[1].name !== name) { g.players[1].name = name; saveSession(); }
    if (S === sess) S.view = viewFor(g, S.me);
    pushToGuest(); render();
  } else if (msg.t === 'act') {
    if (!dawg) { sess.link.send({ t: 'err', id: msg.id, msg: 'Dictionnaire en cours de chargement, réessayez.' }); return; }
    const res = applyAction(g, 1, msg.action, dawg);
    if (!res.ok) { sess.link.send({ t: 'err', id: msg.id, msg: res.error, invalid: res.invalid }); return; }
    afterAction(res.entry);
  } else if (msg.t === 'resign') {
    resign(g, 1); afterAction();
  } else if (msg.t === 'rematch') {
    if (g.over) newRematch();
  }
}
function pushToGuest() {
  if (S?.mode === 'host' && S.link) S.link.send({ t: 'view', view: viewFor(S.game, 1) });
}

async function startGuest(code) {
  if (!code || code.length < 4) { toast('Saisis le code de la partie', true); return; }
  store.set(LS.name, $('playerName').value.trim());
  const sess = { mode: 'guest', me: 1, code, view: null, hostOnline: false };
  modal('Connexion…', `<p>Recherche de la partie <b>${esc(code)}</b>…</p>`, [{ label: 'Annuler', cls: 'ghost', onClick: () => { sess.cancel = true; sess.link?.close(); } }], { dismiss: false });
  try {
    sess.link = await net.join(code, {
      onStatus(on) { sess.hostOnline = on; if (on) sess.link?.send({ t: 'hello', name: playerName() }); else toast('Connexion perdue, reconnexion…', true); if (S === sess) render(); },
      onHostMessage: msg => onHostMessage(sess, msg),
      onError: t => toast(t, true, 4000),
    });
  } catch (e) {
    if (!sess.cancel) modal('Connexion impossible', `<p>${esc(e.message || e)}</p>`, [{ label: 'OK', cls: 'primary' }]);
    return;
  }
  if (sess.cancel) { sess.link.close(); return; }
  sess.hostOnline = true;
  sess.link.send({ t: 'hello', name: playerName() });
  store.set(LS.guest, { code });
  closeModal();
  enterGame(sess);
  setStatus('En attente de la partie…');
}
function onHostMessage(sess, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'view') {
    const prevLen = sess.view?.history.length ?? 0;
    const wasOver = sess.view?.over;
    if (wasOver && !msg.view.over) { closeModal(); toast('Nouvelle partie !'); }
    if (wasOver && msg.view.over) { sess.view = msg.view; if (S === sess) render(); return; }
    sess.view = msg.view;
    if (S !== sess) return;
    syncRack(sess.view.rack);
    busy = false;
    if (!sess.view.over) store.set(LS.guest, { code: sess.code });
    render();
    const h = sess.view.history;
    if (h.length > prevLen && h[h.length - 1].p !== sess.me) announce(h[h.length - 1]);
    if (sess.view.over) { store.del(LS.guest); showEnd(); }
  } else if (msg.t === 'err') {
    busy = false;
    badCells = new Set();
    if (msg.invalid) markInvalid(msg.invalid);
    toast(msg.msg, true);
    render();
  }
}

function resume(save) {
  if (save.mode === 'ai') enterGame({ mode: 'ai', game: save.game, me: 0 });
  else startHost(save);
}

// ——— Partie ———
function enterGame(sess) {
  if (S?.link && S !== sess) S.link.close();
  S = sess;
  placed = new Map(); selected = null; rack = []; badCells = new Set(); busy = false;
  if (sess.game) sess.view = viewFor(sess.game, sess.me);
  if (sess.view) syncRack(sess.view.rack);
  buildBoard();
  show('game');
  render();
  saveSession();
  maybeAiTurn();
}

function saveSession() {
  if (!S || !S.game) return;
  if (S.game.over) { store.del(LS.save); return; }
  store.set(LS.save, { mode: S.mode, game: S.game, code: S.code });
}

function syncRack(letters) {
  // garde l'ordre choisi par le joueur pour les lettres conservées
  const pool = letters.slice();
  const keep = [];
  for (const t of rack) { const k = pool.indexOf(t.l); if (k >= 0) { keep.push(t); pool.splice(k, 1); } }
  rack = keep.concat(pool.map(l => ({ id: ++uid, l })));
  placed = new Map(); selected = null;
}

function myTurn() { return S && S.view && !S.view.over && S.view.turn === S.me && !busy; }

function afterAction(entry) {
  // côté autorité (mode ordinateur ou hôte)
  const g = S.game;
  S.view = viewFor(g, S.me);
  syncRack(S.view.rack);
  saveSession();
  pushToGuest();
  render();
  if (entry && entry.p !== S.me) announce(entry);
  if (g.over) { store.del(LS.save); showEnd(); return; }
  maybeAiTurn();
}

async function maybeAiTurn() {
  if (S?.mode !== 'ai') return;
  const g = S.game;
  if (g.over || g.players[g.turn].kind !== 'ai') return;
  const sess = S;
  busy = true; render();
  const t0 = Date.now();
  try {
    const { act } = await ai({ kind: 'choose', board: g.board, rack: g.racks[g.turn], bagCount: g.bag.length, level: g.players[g.turn].level });
    await new Promise(r => setTimeout(r, Math.max(0, 700 - (Date.now() - t0))));
    if (S !== sess) return;
    const action = act.type === 'play' ? { type: 'play', placements: act.move.placements } : act;
    await dawgReady;
    let res = applyAction(g, g.turn, action, dawg);
    if (!res.ok) res = applyAction(g, g.turn, { type: 'pass' }, dawg);
    busy = false;
    afterAction(res.entry);
  } catch (e) {
    busy = false;
    toast('Erreur de l’ordinateur : ' + e.message, true);
    applyAction(g, g.turn, { type: 'pass' }, dawg);
    afterAction();
  }
}

function playerLabel(p) { return p === S.me ? 'Vous' : S.view.players[p].name.replace(/^Ordinateur · .*/, 'L’ordinateur'); }
function describe(e) {
  if (e.type === 'play') return `${e.words.map(w => w.w).join(', ')} — ${e.score} pts${e.bingo ? ' (scrabble !)' : ''}`;
  if (e.type === 'exchange') return `échange ${e.count} lettre${e.count > 1 ? 's' : ''}`;
  return 'passe son tour';
}
function announce(e) { if (e) toast(`${playerLabel(e.p)} : ${describe(e)}`, false, 3200); }

// ——— Plateau ———
const cells = [];
function buildBoard() {
  const b = $('board');
  if (cells.length) return;
  for (let i = 0; i < N * N; i++) {
    const c = document.createElement('div');
    c.className = 'cell ' + PREMIUM[i] + (i === CENTER ? ' center' : '');
    c.dataset.i = i;
    b.appendChild(c);
    cells.push(c);
  }
  b.addEventListener('click', e => {
    const c = e.target.closest('.cell'); if (!c) return;
    onCellTap(+c.dataset.i);
  });
}
function premiumLabel(i) { return i === CENTER ? '★' : PREMIUM[i]; }

function render() {
  if (!S) return;
  const v = S.view;
  // scores
  const sc = $('scores'); sc.innerHTML = '';
  if (v) v.players.forEach((p, i) => {
    const d = document.createElement('div');
    d.className = 'score' + (!v.over && v.turn === i ? ' turn' : '');
    let dot = '';
    if (S.mode === 'host' && i === 1) dot = `<span class="dot ${S.guestOnline ? 'on' : 'off'}"></span>`;
    if (S.mode === 'guest' && i === 0) dot = `<span class="dot ${S.hostOnline ? 'on' : 'off'}"></span>`;
    d.innerHTML = `<div class="name">${dot}${esc(i === S.me ? p.name + ' (vous)' : p.name)}</div><div class="pts">${v.scores[i]}</div>`;
    sc.appendChild(d);
  });
  $('bagInfo').textContent = v ? `Sac : ${v.bagCount} lettre${v.bagCount > 1 ? 's' : ''}` : '';
  $('netInfo').textContent = S.mode === 'ai' ? '' : `Partie ${S.code}`;

  // plateau
  const board = v ? v.board : new Array(N * N).fill('');
  const last = new Set(v ? v.last : []);
  for (let i = 0; i < N * N; i++) {
    const c = cells[i];
    const ch = board[i];
    const p = placed.get(i);
    c.classList.remove('drop');
    if (ch || p) {
      const l = ch ? ch.toUpperCase() : p.l;
      const blank = ch ? ch !== ch.toUpperCase() : p.b;
      const cls = 'tile' + (blank ? ' blank' : '') + (p ? ' pending' : '') + (!p && last.has(i) ? ' last' : '') + (p && badCells.has(i) ? ' bad' : '');
      const html = `<div class="${cls}"${p ? ` data-id="${p.id}"` : ''}>${l}${blank ? '' : `<sub>${VALUE[l]}</sub>`}</div>`;
      if (c.innerHTML !== html) c.innerHTML = html;
    } else {
      const lab = premiumLabel(i);
      if (c.innerHTML !== lab) c.innerHTML = lab;
    }
  }

  // chevalet
  const r = $('rack'); r.innerHTML = '';
  const usedIds = new Set([...placed.values()].map(p => p.id));
  for (const t of rack) {
    const el = document.createElement('div');
    el.className = 'rtile' + (t.l === '?' ? ' joker' : '') + (selected === t.id ? ' sel' : '');
    if (usedIds.has(t.id)) el.style.visibility = 'hidden';
    el.dataset.id = t.id;
    el.innerHTML = t.l === '?' ? '?' : `${t.l}<sub>${VALUE[t.l]}</sub>`;
    r.appendChild(el);
  }

  // boutons
  const mine = myTurn();
  $('btnPlay').disabled = !mine || placed.size === 0;
  $('btnPass').disabled = !mine;
  $('btnExchange').disabled = !mine || !v.canExchange;
  $('btnRecall').textContent = placed.size ? 'Rappeler' : 'Mélanger';

  // statut
  if (!v) return;
  if (v.over) setStatus('Partie terminée.');
  else if (placed.size && mine) {
    const ev = evaluatePlacement(v.board, placementsList(), null);
    setStatus(ev.ok ? `${ev.words.map(w => `<b>${w.w}</b>`).join(', ')} : <span class="ok">${ev.score} pts</span>${ev.bingo ? ' — scrabble !' : ''}` : esc(ev.error));
  } else if (mine) setStatus('À vous de jouer.');
  else if (busy && S.mode === 'guest') setStatus('<span class="thinking">Envoi</span>');
  else if (S.mode === 'ai') setStatus('<span class="thinking">L’ordinateur réfléchit</span>');
  else if (S.mode === 'host' && !S.guestOnline) setStatus('En attente de l’adversaire…');
  else if (S.mode === 'guest' && !S.hostOnline) setStatus('Reconnexion à l’hôte…');
  else setStatus(`<span class="thinking">${esc(v.players[v.turn].name)} réfléchit</span>`);
}
function setStatus(html) { $('status').innerHTML = html; }

function placementsList() { return [...placed.entries()].map(([i, p]) => ({ i, l: p.l, b: p.b })); }
function markInvalid(words) { badCells = new Set(placed.keys()); render(); setTimeout(() => { badCells = new Set(); render(); }, 2000); }

// ——— Interactions ———
function placeTile(id, i) {
  const t = rack.find(x => x.id === id); if (!t) return;
  if (!S.view || S.view.board[i] || placed.has(i)) return;
  for (const [k, p] of placed) if (p.id === id) placed.delete(k);
  if (t.l === '?') {
    pickBlank(l => { placed.set(i, { id, l, b: true }); selected = null; render(); });
  } else { placed.set(i, { id, l: t.l, b: false }); selected = null; render(); }
}
function unplace(i) { placed.delete(i); render(); }

let suppressClick = false;
function onCellTap(i) {
  if (suppressClick) return;
  if (!myTurn()) return;
  if (placed.has(i)) { unplace(i); return; }
  if (selected != null) placeTile(selected, i);
}

function pickBlank(cb) {
  const grid = document.createElement('div'); grid.className = 'letter-grid';
  for (let k = 0; k < 26; k++) {
    const l = String.fromCharCode(65 + k);
    const b = document.createElement('button'); b.textContent = l;
    b.onclick = () => { closeModal(); cb(l); };
    grid.appendChild(b);
  }
  modal('Lettre du joker', grid, [{ label: 'Annuler', cls: 'ghost' }]);
}

// Glisser-déposer + appui simple (pointer events, compatible tactile)
let drag = null;
function setupDrag() {
  const start = (e, id, fromCell) => {
    if (fromCell != null && !myTurn()) return; // le chevalet reste réorganisable hors de son tour
    drag = { id, fromCell, x: e.clientX, y: e.clientY, moved: false, ghost: null, pid: e.pointerId, src: e.target.closest('.rtile, .tile') };
    e.preventDefault();
  };
  $('rack').addEventListener('pointerdown', e => {
    const el = e.target.closest('.rtile'); if (!el) return;
    start(e, +el.dataset.id, null);
  });
  $('board').addEventListener('pointerdown', e => {
    const el = e.target.closest('.tile.pending'); if (!el) return;
    const i = +el.parentElement.dataset.i;
    start(e, placed.get(i).id, i);
  });
  window.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    if (!drag.moved) {
      drag.moved = true;
      const t = rack.find(x => x.id === drag.id);
      const g = document.createElement('div'); g.className = 'drag-ghost';
      const p = drag.fromCell != null ? placed.get(drag.fromCell) : null;
      drag.letter = p ? p.l : t.l;
      g.textContent = drag.letter;
      document.body.appendChild(g); drag.ghost = g;
      drag.src?.classList.add('ghost-src');
      // au doigt, la lettre est soulevée au-dessus du doigt pour rester visible ; à la souris, pas de décalage
      drag.lift = e.pointerType === 'mouse' ? 0 : 64;
    }
    moveGhost(e);
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag; drag = null;
    d.ghost?.remove(); d.src?.classList.remove('ghost-src');
    setTarget(null);
    if (!d.moved) { // appui simple
      if (d.fromCell != null) { unplace(d.fromCell); suppressClick = true; setTimeout(() => { suppressClick = false; }, 400); }
      else { selected = selected === d.id ? null : d.id; render(); }
      return;
    }
    if (e.type === 'pointercancel') { render(); return; }
    // on dépose exactement sur la case surlignée pendant le glissement
    const c = d.target;
    if (c != null) {
      if (d.fromCell != null) { const p = placed.get(d.fromCell); placed.delete(d.fromCell); placed.set(c, p); render(); }
      else placeTile(d.id, c);
      return;
    }
    const overRack = document.elementFromPoint(e.clientX, e.clientY)?.closest('#rack');
    if (overRack || d.fromCell == null) {
      if (d.fromCell != null) placed.delete(d.fromCell);
      if (overRack) {
        // réordonne le chevalet selon la position du doigt
        const tiles = [...$('rack').children];
        const k = rack.findIndex(x => x.id === d.id);
        const [t] = rack.splice(k, 1);
        let pos = rack.length;
        for (let j = 0, n = 0; j < tiles.length; j++) {
          if (+tiles[j].dataset.id === d.id) continue;
          const r = tiles[j].getBoundingClientRect();
          if (e.clientX < r.left + r.width / 2) { pos = n; break; }
          n++;
        }
        rack.splice(pos, 0, t);
      }
    }
    render();
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

// Case visée : calculée sur la grille à partir du point situé sous la lettre soulevée
function cellAt(x, y) {
  const r = $('board').getBoundingClientRect();
  if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) return null;
  const col = Math.min(N - 1, Math.floor((x - r.left) / (r.width / N)));
  const row = Math.min(N - 1, Math.floor((y - r.top) / (r.height / N)));
  return row * N + col;
}
function canDrop(i) {
  if (i == null || !myTurn() || !S.view) return false;
  return !S.view.board[i] && !(placed.has(i) && placed.get(i).id !== drag?.id);
}
let axisCells = [];
function setTarget(i, blocked = false) {
  cells.forEach(c => c.classList.remove('drop', 'blocked'));
  axisCells.forEach(c => c.classList.remove('axis'));
  axisCells = [];
  if (i == null) return;
  const row = Math.floor(i / N), col = i % N;
  for (let k = 0; k < N; k++) { axisCells.push(cells[row * N + k], cells[k * N + col]); }
  axisCells.forEach(c => c.classList.add('axis'));
  cells[i].classList.add(blocked ? 'blocked' : 'drop');
}
function moveGhost(e) {
  const g = drag.ghost;
  const x = e.clientX, y = e.clientY - drag.lift;
  const onBoard = myTurn() ? cellAt(x, y) : null;
  const ok = canDrop(onBoard);
  if (onBoard !== drag.hover) {
    drag.hover = onBoard;
    if (ok && navigator.vibrate) try { navigator.vibrate(8); } catch { /* */ }
  }
  drag.target = ok ? onBoard : null;
  setTarget(onBoard, onBoard != null && !ok);
  if (ok) {
    // la lettre se cale dans la case visée : ce qu'on voit est l'endroit où elle sera posée
    const r = cells[onBoard].getBoundingClientRect();
    const size = Math.max(r.width * 1.35, 30);
    g.classList.add('snap');
    g.style.width = g.style.height = size + 'px';
    g.style.fontSize = size * 0.62 + 'px';
    g.style.left = r.left + r.width / 2 + 'px';
    g.style.top = r.top + r.height / 2 + 'px';
  } else {
    g.classList.remove('snap');
    g.style.width = g.style.height = g.style.fontSize = '';
    g.style.left = x + 'px'; g.style.top = y + 'px';
  }
}

// ——— Actions ———
async function act(action) {
  if (!myTurn()) return;
  if (S.mode === 'guest') {
    busy = true; render();
    S.link.send({ t: 'act', action, id: Date.now() });
    return;
  }
  await dawgReady;
  if (!dawg) return;
  const res = applyAction(S.game, S.me, action, dawg);
  if (!res.ok) {
    if (res.invalid) markInvalid(res.invalid);
    toast(res.error, true);
    return;
  }
  afterAction(res.entry);
}

function setupActions() {
  $('btnPlay').onclick = () => act({ type: 'play', placements: placementsList() });
  $('btnPass').onclick = () => modal('Passer votre tour ?', '<p>Vous ne marquez aucun point ce tour-ci.</p>', [
    { label: 'Passer', cls: 'primary', onClick: () => { placed = new Map(); act({ type: 'pass' }); } }, { label: 'Annuler', cls: 'ghost' }]);
  $('btnRecall').onclick = () => {
    if (placed.size) { placed = new Map(); selected = null; render(); return; }
    for (let i = rack.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rack[i], rack[j]] = [rack[j], rack[i]]; }
    render();
  };
  $('btnExchange').onclick = () => {
    placed = new Map(); render();
    const chosen = new Set();
    const grid = document.createElement('div'); grid.className = 'letter-grid';
    for (const t of rack) {
      const b = document.createElement('button'); b.textContent = t.l;
      b.onclick = () => { chosen.has(t.id) ? chosen.delete(t.id) : chosen.add(t.id); b.classList.toggle('on'); };
      grid.appendChild(b);
    }
    modal('Échanger des lettres', grid, [
      { label: 'Échanger', cls: 'primary', onClick: () => {
        const letters = rack.filter(t => chosen.has(t.id)).map(t => t.l);
        if (!letters.length) { toast('Aucune lettre choisie', true); return; }
        rack = rack.filter(t => !chosen.has(t.id)).concat(rack.filter(t => chosen.has(t.id)));
        act({ type: 'exchange', letters });
      } },
      { label: 'Annuler', cls: 'ghost' }]);
  };
  $('btnHistory').onclick = showHistory;
  $('btnMenu').onclick = showMenu;
}

function showHistory() {
  const v = S.view; if (!v) return;
  const ul = document.createElement('ul'); ul.className = 'hist';
  const h = v.history.slice().reverse();
  if (!h.length) ul.innerHTML = '<li>Aucun coup joué pour l’instant.</li>';
  for (const e of h) {
    const li = document.createElement('li');
    li.innerHTML = `<div><div class="who">${esc(playerLabel(e.p))}</div>${esc(e.type === 'play' ? e.words.map(w => w.w).join(', ') + (e.bingo ? ' ★' : '') : describe(e))}</div><div class="pts">${e.score ? '+' + e.score : '—'}</div>`;
    ul.appendChild(li);
  }
  modal('Historique', ul, [{ label: 'Fermer', cls: 'ghost' }]);
}

function showMenu() {
  const buttons = [];
  if (S.mode === 'host' && !S.guestOnline) buttons.push({ label: `Inviter (code ${S.code})`, onClick: () => showInvite(S.code) });
  buttons.push({ label: 'Vérifier un mot', onClick: dictTool });
  if (S.view && !S.view.over) buttons.push({ label: 'Abandonner la partie', cls: 'danger', onClick: confirmResign });
  buttons.push({ label: 'Retour à l’accueil', onClick: goHome });
  buttons.push({ label: 'Fermer', cls: 'ghost' });
  modal('Menu', (S.mode === 'ai' ? '<p class="hint">La partie est sauvegardée automatiquement sur cet appareil.</p>' : '') + `<p class="menu-ver">Version ${APP_VERSION}</p>`, buttons);
}
function confirmResign() {
  modal('Abandonner ?', '<p>La victoire sera donnée à votre adversaire.</p>', [
    { label: 'Abandonner', cls: 'danger', onClick: () => {
      if (S.mode === 'guest') { S.link.send({ t: 'resign' }); return; }
      resign(S.game, S.me); afterAction();
    } },
    { label: 'Continuer', cls: 'ghost' }]);
}
function goHome() {
  if (S?.mode === 'host' && S.game && !S.game.over) toast('Partie gardée : vous pourrez la reprendre depuis l’accueil', false, 3500);
  if (S?.link) S.link.close();
  S = null;
  refreshResume();
  show('home');
}

function showEnd() {
  const v = S.view;
  const e = v.end || {};
  const won = e.winners?.includes(S.me), tie = e.winners?.length > 1;
  const rows = v.players.map((p, i) => `<tr><td>${esc(p.name)}${i === S.me ? ' (vous)' : ''}</td><td>${e.adj && e.adj[i] ? (e.adj[i] > 0 ? '+' : '') + e.adj[i] + ' · ' : ''}${v.scores[i]}</td></tr>`).join('');
  let why = '';
  if (e.resigned != null) why = `${esc(playerLabel(e.resigned))} ${e.resigned === S.me ? 'avez' : 'a'} abandonné.`;
  else if (e.outPlayer >= 0) why = `${esc(playerLabel(e.outPlayer))} ${e.outPlayer === S.me ? 'avez' : 'a'} posé ${e.outPlayer === S.me ? 'vos' : 'ses'} dernières lettres.`;
  else why = 'Six tours de suite sans point.';
  const body = `<div class="result"><div class="big">${tie ? 'Égalité !' : won ? 'Victoire ! 🎉' : 'Défaite'}</div><p class="hint">${why}</p><table>${rows}</table></div>`;
  const buttons = [];
  if (S.mode === 'ai') buttons.push({ label: 'Rejouer', cls: 'primary', onClick: () => startAi(S.game.players[1].level) });
  if (S.mode === 'host') buttons.push({ label: 'Revanche', cls: 'primary', onClick: newRematch });
  if (S.mode === 'guest') buttons.push({ label: 'Demander une revanche', cls: 'primary', onClick: () => { S.link.send({ t: 'rematch' }); toast('Demande envoyée'); } });
  buttons.push({ label: 'Voir le plateau', cls: 'ghost' }, { label: 'Accueil', cls: 'ghost', onClick: goHome });
  setTimeout(() => modal('Fin de partie', body, buttons), 600);
}
function newRematch() {
  if (S?.mode !== 'host') return;
  const old = S.game;
  const g = randomStart(createGame(old.players.map(p => ({ ...p }))));
  S.game = g;
  closeModal();
  placed = new Map(); rack = [];
  afterAction();
  toast('Nouvelle partie !');
}

// ——— Dictionnaire ———
function dictTool() {
  const box = document.createElement('div');
  box.innerHTML = '<input id="dictIn" placeholder="Mot à vérifier" autocapitalize="characters" autocomplete="off" spellcheck="false"><div id="dictOut" class="dict-out"></div>';
  modal('Vérifier un mot', box, [{ label: 'Fermer', cls: 'ghost' }]);
  const inp = box.querySelector('#dictIn'), out = box.querySelector('#dictOut');
  const check = async () => {
    const w = inp.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
    if (w.length < 2) { out.textContent = ''; out.className = 'dict-out'; return; }
    await dawgReady;
    const ok = dawg?.has(w);
    out.textContent = ok ? `${w} est valable ✓` : `${w} n’est pas valable ✗`;
    out.className = 'dict-out ' + (ok ? 'yes' : 'no');
  };
  inp.oninput = check;
  setTimeout(() => inp.focus(), 50);
}

// ——— Mise à jour : version.json (sur le serveur) donne le numéro publié ; s'il est plus récent, un bandeau propose de recharger ———
let lastCheck = 0, dismissed = 0;
async function checkUpdate(force) {
  if (!navigator.onLine || (!force && Date.now() - lastCheck < 60000)) return;
  lastCheck = Date.now();
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) return;
    const v = +(await r.json()).version;
    if (v > VER_NUM && v !== dismissed) { $('upd').dataset.v = v; $('upd').hidden = false; }
  } catch { /* hors ligne */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
setInterval(() => { if (document.visibilityState === 'visible') checkUpdate(); }, 30 * 60 * 1000);
$('upd-go').addEventListener('click', async () => {
  saveSession();
  $('upd-go').disabled = true; $('upd-go').textContent = 'Mise à jour…';
  try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); } catch { /* */ }
  location.reload();
});
$('upd-x').addEventListener('click', () => { dismissed = +$('upd').dataset.v; $('upd').hidden = true; });
$('ver').textContent = `Version ${APP_VERSION}`;

// ——— Lancement ———
initHome();
setupDrag();
setupActions();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
setTimeout(() => checkUpdate(true), 3000);
window.addEventListener('beforeunload', () => saveSession());
