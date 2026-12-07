# Vulnérabilités de dépendances — état et arbitrages

> Registre des advis `npm audit`, mesuré le 07/12/2026 sur `main` local. À relire avant
> toute discussion « sécurité » : il dit ce qui est corrigé, ce qui reste, et surtout
> **pourquoi le reste ne s'appelle pas par un simple `npm audit fix`**.

## Comment relire ces chiffres

`npm audit` compte un paquet une fois par chemin d'arrivée : `next` à lui seul porte une
vingtaine d'advis (DoS de l'optimiseur d'images, cache poisoning, XSS dans les scripts
`beforeInteractive`, requêtes furtives…). Un « 32 vulnérabilités » n'est donc pas
32 incidents distincts, et le total ne descendra jamais à zéro par empilement de patchs.

Deux commandes suffisent pour refaire le point :

```bash
(cd backend && npm audit --omit=dev) ; (cd backend && npm audit)
(cd frontend && npm audit --omit=dev) ; (cd frontend && npm audit)
```

## Ce qui a été appliqué

| Application | Avant | Après | Ce qui a bougé |
|---|---|---|---|
| backend | 35 (1 critique, 13 hautes) | 32 (13 hautes) | mises à jour dans les mêmes plages majeures : `@nestjs/common` 10.4.15 → 10.4.22, `debug`, `cross-spawn`, `@tokenizer/*`… |
| frontend | 15 (1 critique, 5 hautes) | 13 (1 critique, 4 hautes) | `follow-redirects` 1.16.1 → 1.16.3 (redirections qui suivaient des identifiants vers un autre domaine), et la chaîne `axios` qui le transporte |
| frontend | 13 | **3** (1 critique, 1 haute, 1 modérée) | retrait de `next-pwa`, déclaré en dépendance de production mais jamais importé — voir plus bas |

Vérifié après application : `nest build` propre, les cinq suites d'API enchaînées
(`bash tests/toutes-les-api.sh`, 261 assertions, 0 échec), `npx tsc --noEmit` +
`npm run build` côté front (24 pages prérendues) puis `accueil.mjs` 14/0 et
`connexion.mjs` 10/0 sur le serveur redémarré.

## Ce qui reste, et pourquoi

Deux choses, au fond : **les correctifs sont dans un majeur suivant d'un framework**
(Next 14 → 16, NestJS 10 → 12), ou **ils n'existent pas encore chez l'éditeur** (`minio`,
`file-type`). Un `npm audit fix --force` ne fait ni l'un proprement : il installe
`exceljs@3.4.0` (contre la série 4.x en production) et réécrit `next`/`@nestjs/*` sous une
version majeure non migée. Ce n'est pas une correction, c'est une migration déguisée, avec
le risque de régression que ça implique.

### Frontend — plus que `next` et `next-intl`

Aucune version 14.x de `next` n'est corrigée : les advis pointent `next@16.5.1`. Le passage
14 → 16 entraîne React 18 → 19, et avec lui la refonte des Server Components, du cache
et de la configuration TypeScript. C'est un chantier à part entière, pas un `audit fix`.
`postcss` (la seule haute restante) arrive par `next`, donc se résout avec lui.

Exposition réelle à date : l'application tourne sur Vercel (le correctif y est appliqué
côté plateforme, indépendamment de la version épinglée dans `package.json`) et en
`next start` local pour la démonstration. Les advis qui comptent pour un auto-hébergement
sont ceux de l'optimiseur d'images et du cache — à traiter avant toute mise en ligne hors
Vercel.

`next-intl` (modérée : open redirect, pollution de prototype sous
`experimental.messages.precompile`) n'est pas non plus câblé — aucun import dans `src/`.
La voie d'exploitation supposerait un catalogue de traductions fourni par un tiers, ce que
le projet n'a pas. Le paquet reste déclaré parce que les langues nationales sont au
cahier des charges ; s'il y reste, ce sera avec un usage réel et une version corrigée.

**Retiré, lui : `next-pwa@5.6.0`.** Il était en `dependencies` de production, sans un seul
import, sans ligne dans `next.config.js`, sans manifeste ni service worker dans `public/` :
rien de ce qu'il promettait ne fonctionnait. En contrepartie il amenait **370 paquets**
installés (la chaîne webpack/workbox) et dix des treize avis du front, dont les trois
hautes `workbox-build` → `rollup-plugin-terser` → `serialize-javascript` (RCE). Après
retrait : 149 paquets audités au lieu de 519. Le README du frontend garde la trace de la
décision et la condition d'un retour (un vrai service worker, si le hors-ligne est retenu).

### Backend — NestJS 10 (13 hautes)

Les paquets `@nestjs/*` d'abord, mais surtout leurs chaînes internes : `@nestjs/cli` tire
`@angular-devkit/*`, `glob`, `inquirer` et `webpack` ; `@nestjs/platform-express` tire
`body-parser` et `multer` ; `@nestjs/swagger` tire `js-yaml` et `lodash`. Une seule advisory
est la propriété de Nest lui-même (`@nestjs/core`, neutralisation de caractères spéciaux).
Les sortir du coup d'un seul demande la migration NestJS 10 → 12 (`@nestjs/platform-express`
12.6.3, `@nestjs/cli` 12.0.15, `@nestjs/swagger` 12.1.3) : adaptateurs d'Express, décorateurs,
version de Node minimale.

Trois méritent d'être nommées plutôt que rangées dans le lot :

- **`multer` (téléversement de visuels par l'ADMIN)** — le seul chemin où une dépendance
  faille directement la surface publique. Le téléchargement est déjà borné (taille, types
  MIME, destination contrôlée par le service de stockage), ce qui limite la portée, mais
  c'est la première à reprendre avec le majeur de NestJS.
- **`file-type` (détection du vrai format d'un visuel téléversé)** — modérée, deux avis :
  boucle infinie du parseur ASF sur une entrée malformée à sous-en-tête de taille nulle, et
  bombes de décompression ZIP par une entrée `[Content_Types].xml`. `@nestjs/common` épingle
  `file-type@20.4.1` en dur, et la plage affectée court de 13.0.0 à 21.3.1 : la dernière 20.x
  (20.5.0) est encore dedans. Rien à faire côté npm — et c'est précisément le paquet qui
  valide les types MIME des uploads, donc son casier est à surveiller.
- **`minio` (stockage S3 compatible)** — l'upload des visuels passe par là. Aucune
  échappatoire par npm : `minio@8.0.7` est la dernière version publiée et la plage
  affectée déclarée par l'audit est `>=7.0.30`, c'est-à-dire toute la lignée 7.x récente
  comme la 8.x. Les deux avis lui parviennent en transitif — `query-string` (haute,
  affectée 5.0.0 → 9.4.1) et `stream-json` (modérée, affectée ≤3.5.0) — et c'est l'éditeur
  de minio qui doit les remonter, pas nous. Sortir de la plage signifierait redescendre
  sous 7.0.30, soit un downgrade majeur du client S3.

### Backend — `exceljs` → `uuid` (modérée)

`exceljs@4.4.0` — la dernière stable publiée — épingle `uuid: ^8.3.0`, donc 8.3.2 se
retrouve installée, et l'advis court sur `<11.1.1`. Le chemin que propose npm est
`exceljs@3.4.0` : cette version-là ne dépend pas de `uuid` du tout, mais elle est deux
majeurs en arrière et son API d'écriture de classeur a bougé. La faille elle-même (`uuid`
sans contrôle de bornes quand un buffer lui est fourni) ne se déclenche que si l'appelant
passe lui-même un `buf` à `uuid.v3/v5/v6` — ce que ni `exceljs` ni le code de l'export ne
font. Trois issues mesurables : attendre qu'`exceljs` élargisse son épingle, forcer
`uuid ≥ 11` par un `overrides` npm — la lignée est passée en `"type": "module"` mais garde un
build CommonJS (`dist/cjs/index.js`), donc à valider sur l'export réel — ou sortir l'export
XLSX du périmètre.

## Ce que ça veut dire pour la soutenance

Rien ici n'est « corrigé plus tard, promis » : les deux applications ont reçu tout ce qui
était corrigeable sans changer de version majeure, plus le retrait d'une dépendance morte,
et le reste est écrit avec son coût réel. Il subsiste 35 avis — 32 au backend (dont 20 en
production), 3 au frontend. La question à poser à l'équipe n'est pas « pourquoi il en reste »,
mais « quand fait-on la migration Next 14 → 16 et NestJS 10 → 12 », parce que c'est elle qui
ferme les deux listes d'un coup.
