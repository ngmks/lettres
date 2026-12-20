# Lettres — jeu de mots sur plateau

Jeu de lettres façon « Scrabble » (règles francophones), jouable dans le navigateur et installable sur iPhone / Android (PWA).

**Jouer :** https://ngmks.github.io/lettres/

## Modes

- **Contre l’ordinateur** — 4 niveaux, fonctionne hors ligne une fois la page chargée :
  - *Débutant* : mots courts, coups modestes ;
  - *Intermédiaire* : bons coups, sans chercher le maximum ;
  - *Confirmé* : joue presque toujours le coup qui rapporte le plus ;
  - *Expert* : meilleur score **et** gestion des lettres gardées (joker, S, équilibre voyelles/consonnes), échange quand le tirage est mauvais.
- **En ligne à deux** — pair-à-pair via [PeerJS](https://peerjs.com) : l’hôte crée une partie et partage un code (ou un lien `?partie=CODE`), l’invité le saisit. Les deux appareils doivent avoir l’application ouverte en même temps. L’appareil hôte arbitre la partie (tirage, validation des mots) ; une partie hébergée est sauvegardée et peut être reprise.

## Règles appliquées

- Plateau 15×15, 102 jetons dont 2 jokers, répartition et valeurs francophones.
- Premier mot sur la case centrale ★ ; ensuite chaque mot touche une lettre posée.
- Prime de 50 points pour un « scrabble » (7 lettres posées).
- Échange possible seulement s’il reste au moins 7 lettres dans le sac.
- Fin : un joueur pose sa dernière lettre quand le sac est vide (il gagne la valeur des lettres adverses, l’adversaire les perd), ou 6 tours consécutifs sans point.
- Un mot refusé est simplement rendu au joueur (pas de pénalité).

## Dictionnaire

`data/ods8.dawg` est un graphe de mots compact (DAWG, 439 Ko, 402 325 mots de 2 à 15 lettres) construit à partir de la liste ODS8 publiée dans [Thecoolsim/French-Scrabble-ODS8](https://github.com/Thecoolsim/French-Scrabble-ODS8). L’ODS (*L’Officiel du jeu Scrabble*) est publié par Larousse ; la liste de mots n’est pas sous licence libre.

Reconstruire : `node tools/build-dawg.mjs liste.txt data/ods8.dawg 15`

## Développement

Aucun outil de build : HTML/CSS/JS (modules ES) servis tels quels par GitHub Pages.

```
python3 -m http.server 8000     # puis http://localhost:8000
node test/dawg.test.mjs liste.txt   # le DAWG contient exactement la liste
node test/sim.test.mjs              # complétude du générateur + parties IA contre IA
node test/levels.mjs                # comparaison des niveaux
```

- `js/rules.js` — plateau, cases bonus, jetons, calcul des points et validation d’une pose
- `js/game.js` — état de partie, actions (jouer, échanger, passer), fin de partie
- `js/ai.js` — générateur de coups (algorithme d’Appel & Jacobson) et niveaux
- `js/net.js` — jeu en ligne PeerJS ; `js/vendor-peerjs.min.js` = PeerJS 1.5.5 (licence MIT)
- `js/app.js` — interface (glisser-déposer ou toucher-poser, joker, échange, historique)
- `sw.js` — cache hors ligne : en ligne, la page, le code et les styles sont toujours rechargés depuis le serveur ; le dictionnaire, PeerJS et les icônes viennent du cache.

## Mises à jour

À chaque publication, incrémenter le même numéro à trois endroits : `APP_VERSION` dans `js/app.js` (affichée en bas de l’accueil et dans le menu de partie), `VERSION` dans `sw.js` et `version.json`. Le jeu lit `version.json` au démarrage, à chaque retour dans l’app et toutes les 30 minutes ; si le numéro publié est plus récent, un bandeau propose de mettre à jour (la partie en cours est sauvegardée avant le rechargement).

« Scrabble » est une marque déposée de Hasbro et Mattel ; ce projet personnel n’y est pas affilié.
