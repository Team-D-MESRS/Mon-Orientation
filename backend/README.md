# Mon Orientation — Backend (API)

API REST de la plateforme nationale d'orientation scolaire. Elle gère l'authentification et les droits d'accès, le catalogue des filières, les dossiers des apprenants (notes, vœux), le moteur d'orientation, le conseiller pédagogique et les statistiques de pilotage.

- **Base des routes** : `http://localhost:8080/api`
- **Documentation interactive** : `http://localhost:8080/api/docs` (Swagger / OpenAPI)

---

## Sommaire

1. [Stack](#stack)
2. [Structure](#structure)
3. [Installation](#installation)
4. [Configuration](#configuration)
5. [Scripts](#scripts)
6. [Base de données](#base-de-données)
7. [Référentiel des filières](#référentiel-des-filières)
8. [Données de démonstration](#données-de-démonstration)
9. [Authentification et droits d'accès](#authentification-et-droits-daccès)
10. [Référence de l'API](#référence-de-lapi)
11. [Moteur d'orientation](#moteur-dorientation)
12. [Conseiller pédagogique](#conseiller-pédagogique)
13. [Tests](#tests)
14. [Limites connues et suite](#limites-connues-et-suite)
15. [Dépannage](#dépannage)
16. [Déploiement sur hébergeur gratuit](#déploiement-sur-hébergeur-gratuit)

---

## Stack

| Élément | Choix |
|---|---|
| Framework | NestJS 10 (TypeScript 5) |
| ORM / base | Prisma 5.22 + PostgreSQL 16 |
| Authentification | Passport JWT : jeton d'accès (15 min) et jeton de rafraîchissement (7 jours, rotation) ; mots de passe hachés avec bcrypt (12 tours) |
| Validation | `class-validator` via une `ValidationPipe` globale (`whitelist`, `forbidNonWhitelisted`, `transform`) |
| Sécurité HTTP | `helmet` (CSP désactivée : API JSON + Swagger), CORS limité à `CORS_ORIGIN`, `@nestjs/throttler` |
| Documentation | `@nestjs/swagger` |
| Conseiller pédagogique | Proxy NestJS vers le service Guido externe ; l’API externe fournie utilise elle-même Gemini |
| Médias Admin | Upload JPEG/PNG/WebP vers MinIO/S3 compatible, activé lorsque les variables `MINIO_*` sont renseignées |
| Validation éditoriale | DTO `class-validator` et schémas Zod pour les brouillons publiés par l’Admin |

---

## Structure

```
backend/
├── prisma/
│   ├── schema.prisma                modèle de données
│   ├── migrations/                  init → referentiel_filieres → parcours_eleve → catalogue_favoris → guide_mesrs
│   ├── data/referentiel-filieres.ts formations après le BEPC (47, sources citées)
│   ├── data/guide-mesrs-2026-2027.json  formations du supérieur (225) et établissements (66), guide officiel du MESRS
│   ├── data/outils/extraire-guide-mesrs.py  extraction du guide (PDF hors dépôt) vers ce JSON
│   ├── seed.ts                      admin + référentiel (idempotent)
│   └── seed-demo.ts                 élèves, notes et comptes fictifs (interdit en production)
├── src/
│   ├── main.ts                      préfixe /api, helmet, CORS, ValidationPipe, Swagger
│   ├── app.module.ts                ConfigModule global, ThrottlerModule, modules métier
│   ├── prisma/                      PrismaService (module global)
│   ├── auth/                        inscription, connexion, refresh, /moi, gardes et décorateurs
│   │   ├── acces-apprenant.guard.ts accès au dossier :nip (élève, parent rattaché, admin)
│   │   ├── roles.guard.ts           @Roles(...) : restriction par rôle
│   │   └── throttler-identifiant.guard.ts  limitation par (IP, identifiant)
│   ├── apprenant/                   profil + bilan des notes, vœux, validation parent, formations mises de côté
│   │   └── bilan-notes.ts           moyennes par matière, points forts (fonction pure)
│   ├── orientation/                 moteur d'orientation et recommandations
│   │   └── profils-filieres.ts      matières clés et seuils par filière, compatibilité des séries
│   ├── filiere/                     catalogue (public) : recherche sans accents, filtres, séries du bac
│   │   └── domaines.ts              domaines (secteurs d'activité) du catalogue
│   ├── conseiller/                  proxy serveur, historique local et filet déterministe
│   └── stats/                       indicateurs de pilotage (DGES / admin)
├── setup.sh                         installation : dépendances, .env, Prisma, migrations, seed
└── .env.example
```

---

## Installation

Prérequis : Node.js 22 et le conteneur PostgreSQL du `docker-compose.yml` racine (`docker compose up -d`).

```bash
cd backend
bash setup.sh                 # npm install, .env, prisma generate, migrate deploy, seed
npm run prisma:seed:demo      # facultatif : données de démonstration
npm run start:dev             # API en mode watch sur :8080
```

À la main, les étapes de `setup.sh` sont :

```bash
npm install
cp .env.example .env          # puis renseigner JWT_SECRET
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
```

---

## Configuration

Variables lues dans `backend/.env` :

| Variable | Obligatoire | Défaut | Rôle |
|---|---|---|---|
| `DATABASE_URL` | oui | — | Connexion PostgreSQL (`postgresql://mo_user:mo_password@localhost:5434/mon_orientation` en local) |
| `JWT_SECRET` | **oui** | — | Signature des jetons ; **le serveur refuse de démarrer sans** |
| `JWT_REFRESH_SECRET` | non | `${JWT_SECRET}-refresh` | Signature des jetons de rafraîchissement |
| `JWT_EXPIRATION` | non | `15m` | Durée du jeton d'accès |
| `JWT_REFRESH_EXPIRATION` | non | `7d` | Durée du jeton de rafraîchissement (et de la session) |
| `PORT` | non | `8080` | Port HTTP |
| `CORS_ORIGIN` | non | `http://localhost:3000` | Origine autorisée pour le frontend |
| `TRUST_PROXY` | non | `false` | `true` derrière nginx, pour que la limitation des tentatives voie l'IP réelle |
| `SEED_ADMIN_PASSWORD` | en production | `admin123` hors production | Mot de passe du compte admin créé par le seed |
| `NODE_ENV` | non | — | `production` interdit le seed de démonstration et impose `SEED_ADMIN_PASSWORD` |
| `MINIO_ENDPOINT`, `MINIO_PORT`, `MINIO_USE_SSL` | pour l’upload Admin | `localhost:9000`, SSL désactivé | Endpoint MinIO/S3 interne ; endpoint sans protocole |
| `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` | pour l’upload Admin | — | Identifiants de stockage ; secrets serveur uniquement |
| `MINIO_BUCKET` | pour l’upload Admin | — | Bucket dédié aux médias de la plateforme |
| `MINIO_PUBLIC_URL` | pour l’upload Admin | — | URL HTTPS publique, dont le chemin `/bucket/` est ajouté au lien retourné |
| `EDUCMASTER_API_URL` | non | — | Prévu pour l'intégration EducMaster (tâche 2.1), non utilisé |
| `GUIDO_API_URL` | pour le conseiller | — | URL de base du service Guido ; configurer une URL HTTPS en production |
| `GUIDO_API_KEY` | pour le conseiller | — | Clé envoyée dans `X-API-Key`, gardée uniquement dans les secrets du backend |
| `GUIDO_ALLOW_INSECURE_HTTP` | non | `false` | Dérogation de développement uniquement pour une API HTTP distante ; ne jamais activer en production |

Ne jamais versionner `.env`. En production, utiliser des secrets longs et aléatoires (par exemple `openssl rand -base64 48`).

---

## Scripts

| Script | Effet |
|---|---|
| `npm run start:dev` | API en mode watch (recompile et relance à chaque modification de `src/`) |
| `npm run build` / `npm run start:prod` | Compilation dans `dist/` / exécution compilée |
| `npm run prisma:generate` | Régénère le client Prisma après modification du schéma (à faire avant tout seed : un client périmé fait échouer `prisma:seed`) |
| `npm run prisma:migrate` | `prisma migrate dev` (création de migration, terminal interactif) |
| `npm run prisma:studio` | Interface web d'exploration de la base |
| `npm run prisma:seed` | Admin + référentiel des filières (idempotent) |
| `npm run prisma:seed:demo` | Élèves, notes et comptes de démonstration (idempotent, refusé si `NODE_ENV=production`) |
| `npx tsc --noEmit` | Vérification des types |

`npm run lint` et `npm run format` sont déclarés, mais ESLint et Prettier ne sont pas encore installés.

---

## Base de données

### Modèle

| Table | Contenu |
|---|---|
| `utilisateurs` | Comptes : NIP (élèves) ou email, rôle (`APPRENANT`, `PARENT`, `ETABLISSEMENT`, `DGES`, `ADMIN`), mot de passe haché, `actif` |
| `sessions` | Jetons émis : une session par jeton de rafraîchissement, supprimée à la rotation ou à la déconnexion |
| `apprenants` | Dossier élève identifié par le **NIP** : identité, département, commune, **classe** (`palier`), **série** ; rattaché au plus à un compte |
| `parent_apprenant` | Liens parent ↔ enfant (relation : père, mère, tuteur…) |
| `notes` | Notes par matière, trimestre et année scolaire (unicité sur ces quatre champs) |
| `filieres` | Catalogue : code unique, type, niveau d'accès, diplômes, métiers, débouchés, conditions, séries admises, lieux, bourses, taux d'insertion, **sources**, **domaines** (tableau de codes) ; pour le supérieur, données du guide du MESRS : places avec bourse, aides ou places partiellement payantes, mode d'entrée, séries et matières du classement, établissement |
| `etablissements` | Établissements du supérieur du guide du MESRS (code stable, sigle, université) ; prévu aussi pour la synchronisation EducMaster |
| `favoris` | Formations mises de côté par un élève (clé : NIP + filière, 50 au plus) ; supprimées avec l'élève ou la filière |
| `preferences` | Vœux : jusqu'à 3 filières par élève **et par classe** (unicité), motivation, validation parent |
| `recommandations` | Sorties du moteur : score, explication, **critères détaillés** (JSON), active ou archivée |
| `conversations_ia` | Historique des échanges avec le conseiller |

Énumérations : `Palier` (`QUATRIEME`, `TROISIEME`, `PREMIERE`, `TERMINALE`), `NiveauAcces` (`APRES_BEPC`, `APRES_BAC`), `TypeFiliere` (`GENERALE`, `TECHNIQUE`, `TECHNIQUE_AGRICOLE`, `PROFESSIONNELLE`, `UNIVERSITE` — `ECOLE_METIER` retiré le 17/09/2026, les écoles des métiers sont des établissements, pas des filières, depuis le lot 3).

### Migrations

| Migration | Contenu |
|---|---|
| `20260913100532_init` | Schéma initial |
| `20260913133911_referentiel_filieres` | Filière : `code`, `niveauAcces`, `seriesAdmises`, `ouSeFormer`, `sources` ; `bourses` facultatif |
| `20260913155635_parcours_eleve` | Apprenant : `palier`, `serie` ; vœux uniques par classe, date de validation parent ; `criteres` des recommandations |
| `20260914155352_guide_mesrs` | Filière : `quotaBourses`, `quotaAides`, `modeEntree`, `seriesRecommandees`, `matieresClassement`, `matieresCles` ; établissement : `code` (unique), `sigle`, `universite`, département et commune facultatifs |
| `20260914000931_catalogue_favoris` | Extension `unaccent` (recherche sans accents, extension « de confiance » : pas besoin d'être superutilisateur) ; Filière : `domaines` ; table `favoris` |

Pour **créer une migration** dans un terminal interactif : `npm run prisma:migrate -- --name <nom>`.

Dans un environnement non interactif (CI, script, agent), `prisma migrate dev` refuse de s'exécuter. On génère alors la migration à partir de la base, puis on l'applique :

```bash
D="prisma/migrations/$(date +%Y%m%d%H%M%S)_<nom>" && mkdir -p "$D"
npx prisma migrate diff --from-schema-datasource prisma/schema.prisma \
  --to-schema-datamodel prisma/schema.prisma --script > "$D/migration.sql"
# relire le SQL généré, puis :
npx prisma migrate deploy && npx prisma generate
```

Utiliser toujours le binaire Prisma local (`npx` depuis `backend/`). Lancé depuis un autre dossier, `npx prisma` télécharge une autre version majeure, incompatible avec le client 5.x.

---

## Référentiel des filières

Le catalogue compte **272 formations**, de deux origines :

- **Supérieur public (225)** : extrait du *Guide d'information et de sensibilisation des nouveaux bacheliers 2026-2027* du MESRS (source officielle, page citée sur chaque fiche), avec ses 66 établissements. Le PDF reste hors dépôt ; `prisma/data/outils/extraire-guide-mesrs.py` (pdfplumber) produit `guide-mesrs-2026-2027.json`, lu par le seed. Le script normalise les séries (« C, D et DEAT/PV » → C, D, DEAT), rapproche les matières du classement de celles des bulletins, et garde leur code aux 19 anciennes fiches du supérieur qui ont un équivalent : leurs identifiants, vœux et favoris restent valides. Pour une nouvelle édition du guide : ajuster les pages de `SECTIONS`, relancer avec `--controle`, relire les contrôles, puis relancer le seed.
- **Après le BEPC (47)** : `prisma/data/referentiel-filieres.ts`, constitué à partir de sources publiques (Office du Baccalauréat, gouv.bj, communiqués du MESTFP relayés par la presse), à faire valider par le MESTFP.

Chaque filière a au moins un **domaine** parmi les 16 de `src/filiere/domaines.ts` (agriculture, numérique, santé, BTP…). Ce classement a été fait par l'équipe à partir des intitulés, et non repris des sources : il est à faire valider avec le référentiel. Le seed s'arrête si une filière n'a pas de domaine ou en a un inconnu.

| Famille | Nombre | Exemples de codes |
|---|---|---|
| Baccalauréat général | 5 | `BAC-A1`, `BAC-C`, `BAC-D` |
| Baccalauréat technique + DT | 9 + 5 | `BAC-F3`, `BAC-G2`, `BAC-EA`, `DT-DEV-WEB-MOBILE` |
| Formation professionnelle (DTM, EFMS) | 9 + 2 | `DTM-LTP-ELEC-ENERGIE`, `EFMS-HYGIENISTE-SALLES` |
| Technique agricole (DTM, DEAT) | 10 + 1 | `DTM-LTA-PORCINS`, `DEAT` |
| Écoles des métiers de référence | 6 | `EDM-NUMERIQUE` |
| Supérieur (UAC, INSTI, ENSET, IMSP) | 20 | `UNIV-FSS-MEDECINE`, `UNIV-EPAC-GC` |

Règles de rédaction :

- Le `code` est l'identifiant stable : le seed fait un *upsert* dessus. Modifier une entrée puis relancer `npm run prisma:seed` suffit à mettre la base à jour.
- Une information introuvable reste absente. Aucun taux d'insertion n'est renseigné, faute de donnée publique.
- Chaque entrée cite ses sources avec un indicateur `officielle` ; le frontend affiche « À confirmer » quand aucune n'est officielle.
- Les filières sans code (anciennes données de démonstration) sont supprimées par le seed, tant que rien ne les référence.

Le référentiel doit être **validé et complété par le ministère** : liste des établissements, taux d'insertion, offre universitaire complète.

---

## Données de démonstration

`npm run prisma:seed:demo` crée 3 élèves fictifs avec leurs notes des trois trimestres 2025-2026, plus un compte parent et un compte DGES. Le mot de passe est `Demo2026!`.

| NIP / identifiant | Profil | Compte |
|---|---|---|
| `DEMO-3E-0001` | Fatou, 3e, Littoral | oui |
| `DEMO-TLE-0001` | Koffi, Terminale D, Borgou | oui |
| `DEMO-4E-0001` | Adama, 4e, Zou | non : inscription avec la date de naissance 2012-07-08 |
| `parent.demo@monorientation.bj` | Moussa, père de Fatou | oui |
| `dges.demo@monorientation.bj` | DGES | oui |

Les matières utilisées sont Mathématiques, PCT, SVT, Français, Anglais, Histoire-Géographie, EPS, et Philosophie en Terminale. Les profils du moteur s'appuient sur ces libellés.

---

## Authentification et droits d'accès

### Parcours

1. **Inscription**, `POST /auth/inscription` :
   - **élève** : NIP et **date de naissance**, qui doivent correspondre à un dossier existant pas encore rattaché à un compte. C'est une vérification provisoire, en attendant l'authentification EducMaster ;
   - **parent** : email obligatoire, sans NIP. Le rattachement parent-enfant est fait par l'établissement ou l'administration, jamais par le parent lui-même ;
   - les rôles `ETABLISSEMENT`, `DGES` et `ADMIN` ne peuvent pas s'auto-inscrire (400).
2. **Connexion**, `POST /auth/connexion` : `identifiant` (NIP ou email) et `motDePasse`. La réponse contient `user`, `accessToken` et `refreshToken`.
3. **Appels authentifiés** : en-tête `Authorization: Bearer <accessToken>`.
4. **Rafraîchissement**, `POST /auth/refresh` : chaque jeton de rafraîchissement ne sert qu'une fois ; il est révoqué et remplacé par une nouvelle paire (rotation).
5. **Déconnexion**, `POST /auth/deconnexion` (authentifiée) : révoque toutes les sessions de l'utilisateur.

### Règles d'accès

| Ressource | Qui y a accès |
|---|---|
| Catalogue (`/filiere`) | Public |
| Dossier d'un élève (`/apprenant/:nip`, `/orientation/:nip`, `/conseiller/:nip`) | L'élève lui-même, un **parent rattaché**, un administrateur (`AccesApprenantGuard`) |
| Saisie des vœux | L'élève uniquement |
| Validation des vœux | Le parent rattaché uniquement |
| Formations mises de côté | Consultation : dossier ; ajout et retrait : l'élève uniquement |
| Statistiques (`/stats`) | `DGES`, `ADMIN` (`RolesGuard`) |

Les autres cas renvoient 403. Le DGES n'a pas accès aux dossiers individuels. L'accès du rôle `ETABLISSEMENT` à ses élèves reste à implémenter (tâche 2.10).

### Protections

- `JWT_SECRET` obligatoire ; chaque jeton porte un identifiant unique (`jti`).
- Limitation à **5 tentatives par minute** sur la connexion et l'inscription, comptées par couple (IP, identifiant). Dans un établissement, beaucoup d'élèves partagent la même connexion : un blocage par IP seule gênerait toute une classe.
- Messages d'erreur génériques (« Identifiants invalides », « NIP ou date de naissance incorrects… »), pour ne pas révéler quels comptes existent.
- Toutes les entrées passent par des DTO validés ; les champs inconnus sont rejetés.

---

## Référence de l'API

Toutes les routes sont préfixées par `/api`. « Dossier » désigne l'accès décrit plus haut : l'élève, un parent rattaché ou un admin.

### Authentification

| Méthode | Route | Accès | Description |
|---|---|---|---|
| POST | `/auth/inscription` | public (5/min) | Créer un compte élève (NIP + date de naissance) ou parent (email) |
| POST | `/auth/connexion` | public (5/min) | Se connecter avec un NIP ou un email |
| POST | `/auth/refresh` | public | Échanger un jeton de rafraîchissement (rotation) |
| POST | `/auth/deconnexion` | connecté | Révoquer toutes les sessions |
| GET | `/auth/moi` | connecté | Profil, dossier élève rattaché (`apprenant`), enfants (`enfants`) avec leur classe |

### Catalogue

| Méthode | Route | Accès | Description |
|---|---|---|---|
| GET | `/filiere` | public | Liste paginée ; filtres `type`, `niveau` (`APRES_BEPC`, `APRES_BAC`), `departement`, `search`, `serie` (ex. `D`), `domaine`, `bourses` et `officielle` (`true` ou `false`), `page`, `limit` (500 au maximum). Un paramètre répété ou une valeur inconnue renvoie 400 |
| GET | `/filiere/filtres` | public | Valeurs des filtres : domaines (libellé, nombre de filières) et séries du bac (libellé, fiche du bac) |
| GET | `/filiere/:id` | public | Fiche complète (sources et domaines inclus) |
| GET | `/filiere/:id/debouches` | public | Débouchés, métiers, taux d'insertion |

- **Recherche** (`search`) : insensible à la casse et aux accents (« electricite », « oeuvre »). Elle porte sur le nom, le code, la description, les débouchés, les métiers, les diplômes, le lieu de formation et les domaines. Les filières dont le nom contient le texte viennent en premier.
- **Série** (`serie`) : ne garde que les filières du supérieur qui admettent la série, avec la même règle que le moteur (`compatibiliteSerie`). Chaque résultat porte `accesSerie` : `ADMISE` ou `SOUS_CONDITIONS`. Les filières dont les séries admises ne sont pas renseignées sont écartées.
- **Source officielle** (`officielle=false`) : liste les fiches encore à confirmer, pratique pour la relecture par le ministère.

### Apprenant

| Méthode | Route | Accès | Description |
|---|---|---|---|
| GET | `/apprenant/:nip` | dossier | Profil (classe, série, département) et **bilan** : moyennes par matière, moyenne générale, points forts, matières à renforcer |
| GET | `/apprenant/:nip/notes` | dossier | Notes brutes |
| GET | `/apprenant/:nip/parcours` | dossier | Années scolaires suivies |
| GET | `/apprenant/:nip/preferences` | dossier | Vœux par classe, filières incluses |
| POST | `/apprenant/:nip/preferences` | élève | Enregistrer ses vœux, en 3e ou en Terminale ; recalcule les recommandations |
| POST | `/apprenant/:nip/preferences/validation` | parent | Valider les vœux de l'enfant |
| GET | `/apprenant/:nip/favoris` | dossier | Formations mises de côté, les plus récentes d'abord (`filiereId`, `ajouteLe`, `filiere`) |
| PUT | `/apprenant/:nip/favoris/:filiereId` | élève | Mettre une formation de côté (204, sans effet si elle l'est déjà ; 400 au-delà de 50 ; 404 si la filière n'existe pas) |
| DELETE | `/apprenant/:nip/favoris/:filiereId` | élève | Retirer une formation mise de côté (204, sans effet si elle ne l'était pas) |

Corps de `POST /preferences` :

```json
{ "filiereId1": "uuid", "filiereId2": "uuid", "filiereId3": "uuid", "motivation": "texte (≤ 1000)" }
```

Règles appliquées :

- 1 à 3 vœux distincts, et pas de 3e vœu sans 2e ;
- filières du niveau de la classe (après le BEPC en 3e, après le bac en Terminale) ;
- saisie refusée en 4e et en 1re (400) ;
- toute modification des vœux annule la validation du parent ; un ré-enregistrement à l'identique la conserve.

### Orientation

| Méthode | Route | Accès | Description |
|---|---|---|---|
| GET | `/orientation/:nip/recommandations` | dossier | Recommandations actives de la classe actuelle, triées par score |
| POST | `/orientation/:nip/calcul` | dossier | Recalcule les recommandations (les précédentes sont archivées) |
| GET | `/orientation/:nip/explain/:id` | dossier | Détail d'une recommandation de ce dossier (404 sinon) |

Chaque recommandation contient `score` (0 à 100), `explication` (texte) et `criteres`, une liste de `{ critere, points, detail, alerte?, rang? }`.

### Conseiller et statistiques

| Méthode | Route | Accès | Description |
|---|---|---|---|
| POST | `/conseiller/:nip/chat` | élève, parent rattaché (10/min par compte) | Question écrite `{ message (≤ 2000), conversationId? }` → `{ conversationId, reponse, outilsUtilises: [] }`. Le backend relaie au bot externe ; 503 si l’API n’est pas configurée ou disponible |
| GET | `/conseiller/:nip/historique` | dossier | 10 dernières conversations |
| GET | `/stats/national` | DGES | Effectifs agrégés, catalogue et répartition par type |
| GET | `/stats/departements` | DGES | Indicateurs territoriaux agrégés |
| GET | `/stats/departement/:code` | DGES | Indicateurs agrégés d'un département |
| GET | `/stats/filiere` | DGES | Répartition et taux d'insertion moyen par type |
| GET | `/stats/observatoire?debut=AAAA-MM-JJ&fin=AAAA-MM-JJ&departement=...` | DGES | Stocks, activités de parcours, usage consenti et qualité du catalogue ; valeurs agrégées |
| GET | `/stats/export?format=csv&debut=...&fin=...&departement=...` | DGES | Export CSV ou XLSX du même observatoire, sans dossiers nominatifs (`format=csv` ou `format=xlsx`) |

### Administration éditoriale et CMS

Les routes suivantes nécessitent un JWT de rôle `ADMIN`. Les modifications restent des brouillons jusqu’à publication explicite ; la restauration de l’historique crée un nouveau brouillon.

| Méthode | Route | Description |
|---|---|---|
| GET | `/admin/resume`, `/admin/catalogue`, `/admin/etablissements`, `/admin/pages`, `/admin/brouillons`, `/admin/historique` | Charger la console, y compris les éléments archivés |
| POST | `/admin/brouillons` | Créer un brouillon validé selon son type |
| PATCH / DELETE | `/admin/brouillons/:id` | Modifier ou supprimer un brouillon non publié ; l’opération est journalisée |
| POST | `/admin/brouillons/:id/publier` | Publier explicitement le contenu du brouillon |
| POST | `/admin/historique/:id/restaurer` | Créer un brouillon à partir d’une version antérieure |
| POST | `/admin/media` | Téléverser JPEG/PNG/WebP, 8 Mo maximum, vers le stockage MinIO/S3 configuré |
| GET | `/contenu-site/:slug` | Public ; retourne uniquement une page CMS publiée (jamais un brouillon) |
| POST | `/analytics/evenements` | Public et limité en débit ; le frontend ne l’appelle qu’après opt-in et n’envoie qu’un type et une dimension autorisés |

L’upload média reste indisponible tant que les variables `MINIO_*` ne sont pas configurées. En production, l’URL publique du stockage doit être en HTTPS et le bucket dédié ne doit autoriser la lecture publique que pour le préfixe d’images indiqué dans la configuration.

---

## Moteur d'orientation

Le code se trouve dans `src/orientation/orientation.service.ts` et `profils-filieres.ts`. Le moteur **propose, il ne décide pas** : chaque point du score est justifié par une phrase adressée à l'élève.

1. **Filières candidates** selon la classe :
   - en 4e et en 3e, filières accessibles après le BEPC (en 4e : « pistes à explorer ») ;
   - en 1re et en Terminale, filières accessibles après le bac, dont les **séries admises** incluent celle de l'élève. Une filière réservée aux bacs techniques est exclue pour un bac général ; une filière « sous conditions » est pénalisée.
2. **Barème sur 100** :

| Critère | Points |
|---|---|
| Résultats dans les **matières clés** de la filière (8/20 donne 0, 16/20 ou plus donne le maximum) | jusqu'à 60 |
| Sans matière clé identifiée : moyenne générale comptée pour moitié | jusqu'à 30 |
| Vœu de l'élève : 1er / 2e / 3e choix | 30 / 20 / 10 |
| Seuil publié non atteint (par exemple 12/20 dans les matières de spécialité pour un bac technique, 10/20 pour un DTM) | −15 (alerte) |
| Série admise sous conditions | −10 (alerte) |
| Taux d'insertion, uniquement s'il est connu | jusqu'à 10 |

3. **Sélection** : les 5 meilleures filières, avec **au plus deux par famille** (par type au secondaire, par établissement au supérieur) pour varier les propositions. Les vœux de l'élève sont toujours évalués, même hors du top 5.
4. **Historique** : les anciennes recommandations sont désactivées, pas supprimées.

Le bilan des notes (`src/apprenant/bilan-notes.ts`) porte sur l'année scolaire la plus récente. Les moyennes sont ramenées sur 20 **sans coefficients** : ils seront appliqués avec les données EducMaster. Une matière est un point fort à partir de 14/20 et à renforcer sous 10/20.

**À valider** : les matières clés et les seuils par filière sont une première version déduite des intitulés et des conditions publiées, à valider par les conseillers d'orientation de la DGES. En l'état, de nombreuses filières partagent le même profil, ce qui produit des égalités de score.

---

## Conseiller pédagogique

Le backend ne contacte plus Gemini directement et n’embarque plus le SDK Google. Le contrôleur NestJS conserve l’authentification JWT, les règles d’accès élève/parent et la limitation de débit, puis relaie les messages à l’API Guido fournie par le projet. **Cette API distante utilise elle-même Gemini** (sa documentation mentionne une clé Gemini côté service et des erreurs de modèle 502/503) : cette refonte retire donc la dépendance LLM directe du dépôt, pas le LLM de l’hébergeur du bot.

### Échange et données

Le service externe est sans état. À chaque tour, le backend envoie au serveur distant `conversation_id`, la question et les 12 derniers échanges `{question, reponse}`. Le NIP reste utilisé uniquement par le backend pour les contrôles d’accès et le stockage local ; il n’est pas inclus dans le corps de l’appel externe. Le dossier, les notes, les recommandations et les vœux de l’élève ne sont plus ajoutés au contexte. Les conversations continuent d’être conservées dans `conversations_ia`.

Le bot fourni est présenté comme un assistant général sur les métiers et formations techniques (LTP, LTA, EFMS) au Bénin. Son contrat ne prévoit ni consultation du profil scolaire, ni langue sélectionnée, ni message audio. L’interface a donc été recentrée sur les questions textuelles en français et avertit qu’elle ne consulte pas le dossier scolaire. L’API distante déclare `GET /api/health` et `POST /api/chat`; le second exige l’en-tête `X-API-Key` dans Swagger.

### Configuration et sécurité

1. Copier `backend/.env.example` vers `backend/.env`, puis renseigner `GUIDO_API_KEY` comme secret **côté backend seulement**.
2. `GUIDO_API_URL` doit désigner l’origine de l’API (par exemple `https://guido.example.bj`). Le code refuse par défaut les URLs HTTP distantes. Le serveur fourni actuellement par IP ne propose que `http://13.140.158.110:8010`; demander au propriétaire une terminaison HTTPS ou un accès réseau privé avant d’y envoyer clé ou conversations.
3. `GUIDO_ALLOW_INSECURE_HTTP=true` n’est prévu que pour du développement explicitement autorisé, hors production. Le trafic HTTP expose la clé et le contenu en transit ; ne pas l’activer en production.
4. Redémarrer le backend après modification de `.env`. Aucun secret ne doit être inscrit dans le frontend, versionné ou envoyé dans le chat.

La documentation Swagger de l’API déclare `X-API-Key` obligatoire, mais l’interface publique `/` semble appeler `/api/chat` sans cet en-tête. À confirmer auprès du propriétaire du service avant le déploiement. La politique de conservation et de traitement des conversations par ce service externe doit également être vérifiée avant d’y transmettre des échanges d’élèves.

### Vérification

- `cd backend && npm run test:guido-api` démarre un faux serveur HTTP sur loopback et vérifie l’en-tête secret, le contrat JSON, l’historique, l’absence de NIP dans le corps, le filet local de détresse et le refus du HTTP distant non sécurisé. Aucune question n’est envoyée au chatbot réel.
- `bash tests/api/conseiller.sh` vérifie les droits, la validation, le stockage local et le filet déterministe sans appel externe.
- `node tests/e2e/conseiller.mjs` vérifie la présentation, les espaces élève/parent et l’interface adaptée, sans soumettre de question.

## Tests

Les tests de bout en bout se trouvent dans le dossier racine `tests/`, et s'exécutent avec l'API lancée :

```bash
bash tests/api/securite.sh        # 37 vérifications
bash tests/api/parcours-eleve.sh  # 38 vérifications (nécessite le seed de démonstration)
bash tests/api/conseiller.sh          # droits, validation, filet local et limitation ; aucun appel externe
(cd backend && npm run test:guido-api) # contrat JSON via un mock local, sans appel au service réel
bash tests/api/catalogue.sh       # 66 vérifications : recherche, filtres, séries, domaines, supérieur (guide du MESRS), formations mises de côté
```

Il n'y a pas encore de tests unitaires (Jest n'est pas configuré) : c'est l'objet des tâches 7.1 et 7.3.

---

## Limites connues et suite

- **EducMaster** non connecté (tâche 2.1) : les notes proviennent du seed de démonstration.
- **Conseiller pédagogique** : prototype du niveau B, pas encore testé avec une vraie clé. Supervision, jeu de questions de référence, streaming et hébergement des données restent à faire (voir [Conseiller pédagogique](#conseiller-pédagogique)).
- **Rôle Établissement** : espace de connexion et fonctions propres non implémentés dans ce chantier (explicitement hors périmètre). L’Admin gère les fiches des établissements de formation, mais pas les comptes, les rôles ni les rattachements parent-enfant.
- **Données éditoriales** : les pages statiques sont éditables dans le CMS pour l’Accueil, la FAQ, le guide et le contact ; les autres pages et les contenus non déclarés restent dans le code. Les exports disponibles sont CSV/XLSX, pas PDF.
- **Filière ↔ établissement** : `OffreFormation` (table de jonction, depuis le lot 3 du 16/09) rattache une même fiche technique à plusieurs établissements, avec durée et source par offre ; le supérieur garde un établissement unique (`Filiere.etablissementId`). Le champ texte `ouSeFormer` reste pour les fiches sans lieu connu.
- **Infrastructure et migration** : les 15 migrations, `20261009023000_admin_cms_analytics` comprise, ont été jouées avec succès sur une PostgreSQL 16 neuve via `backend/Dockerfile` ; elles restent à rejouer sur la base distante de l'équipe. Le stockage média nécessite un MinIO/S3 configuré et un bucket dédié en lecture publique uniquement sous `uploads/filieres/`. Le `docker-compose.dev.yml` reste à fiabiliser ; aucun service MinIO n'est provisionné automatiquement par ce dépôt. La procédure d'hébergement gratuit est décrite dans [Déploiement sur hébergeur gratuit](#déploiement-sur-hébergeur-gratuit).

---

## Dépannage

| Symptôme | Solution |
|---|---|
| `Error: Configuration key "JWT_SECRET" does not exist` au démarrage | Renseigner `JWT_SECRET` dans `.env` |
| L'API sert l'ancien code alors que `dist/` est à jour | Un `node dist/main` orphelin tient le port 8080 : `ss -ltnp \| grep :8080`, arrêter le processus. `nest start --watch` ne relance son serveur qu'après un vrai changement de contenu dans `src/` (un simple `touch` ne suffit pas) |
| `npx prisma …` télécharge prisma 8 | Commande lancée hors de `backend/` : se placer dans `backend/` |
| `P2002` (contrainte d'unicité) à l'inscription | Un compte existe déjà pour ce NIP ou cet email (l'API renvoie normalement 409) |
| Le conseiller répond « pas encore configuré » | Renseigner `GUIDO_API_URL` et `GUIDO_API_KEY` dans `backend/.env`, puis relancer le backend ; l’URL distante doit être en HTTPS |
| 429 à la connexion | Plus de 5 tentatives en une minute pour cet identifiant depuis cette IP : patienter une minute |

---

## Déploiement sur hébergeur gratuit

`backend/Dockerfile` construit une image Node 24 multi-étapes (~750 Mo) qui applique les migrations Prisma au démarrage, puis lance `dist/main`. Validé en local sur une PostgreSQL 16 neuve : les 15 migrations s'appliquent (extension `unaccent` comprise), `/api/health` répond 200, la recherche accentuée/insensible aux accents et la connexion élève-parent fonctionnent.

### Quel hébergeur gratuit

Aucun de ces hébergeurs ne convient à une exploitation réelle : ils servent à démontrer la plateforme. Le choix se joue sur deux contraintes — la carte bancaire et la mise en veille.

| Hébergeur | Carte bancaire | Veille | Base de données |
|---|---|---|---|
| **Render free** | non | endormi après 15 min sans trafic, reprise de 30 à 60 s | Neon (voir ci-dessous) ; la base gratuite Render est supprimée au bout de 30 jours |
| **Railway** (essai) | non | pas de veille pendant l'essai | PostgreSQL du projet, 0,5 Go de volume |
| **Koyeb free** | oui | veille annoncée après 1 h sans trafic par des sources tierces | 1 Go, limité à 5 h de temps actif par jour |

L'essai Railway dure 30 jours ou 5 $ de consommation (environ un mois pour cette API), puis le plan Free alloue 1 $ par mois : le service se coupe dès que le crédit est épuisé.

Rendu à 512 Mo de RAM, l'API tient, mais évitez les exports XLSX lourds et les requêtes analytiques simultanées. Pour neutraliser la veille de Render pendant une soutenance, appelez `/api/health` toutes les 10 minutes — un surveillant de statut gratuit fait ce travail.

### 1. Créer la base PostgreSQL

Sur [Neon](https://neon.tech) : nouveau projet, région **AWS eu-central-1 (Francfort)** pour rester près de la région Render, mot de passe fort. Supabase a été essayé en premier mais Render n'arrivait pas à le joindre (cause exacte non tranchée, possiblement l'IPv6 requis par la connexion directe de Supabase en plan gratuit) ; Neon fonctionne sans ce souci. Conserver l'URI **Direct connection**, pas celle avec `-pooler` dans le nom d'hôte : le mode transaction du pooler casse `prisma migrate deploy`.

### 2. Appliquer les migrations et charger les données (une seule fois)

```bash
cd backend
export DATABASE_URL="postgresql://<utilisateur>:<mot-de-passe>@<nom-projet>.eu-central-1.aws.neon.tech/<base>?sslmode=require"
npx prisma migrate deploy
npx prisma generate          # indispensable : un client périmé fait échouer le seed
npm run prisma:seed          # référentiel des filières (45 après le BEPC, 225 du supérieur)
npm run prisma:seed:demo     # comptes de démonstration — refusé si NODE_ENV=production
```

Sans Node sur le poste, ces commandes peuvent être jouées depuis l'image : `docker build --target build -t mo-build .` puis `docker run --rm -e DATABASE_URL=… -e NODE_ENV=preview mo-build npx prisma db execute --file …` ou `npm run prisma:seed` dans le conteneur.

### 3. Déployer le conteneur

**Render (gratuit, sans carte) — voir `render.yaml` à la racine du dépôt.** Dans le tableau de bord : New → **Blueprint**, connecter le repo `Team-D-MESRS/Mon-Orientation`. Le fichier déclare déjà le Dockerfile (contexte `backend/`), la région Francfort, le plan gratuit, le health check `/api/health` et les variables, à l'exception de `DATABASE_URL` (`sync: false`) à saisir au moment de la création ou dans le service ensuite. Les secrets JWT sont générés par Render (`generateValue: true`). L'application écoute sur le `PORT` injecté par Render (10000) : **ne pas fixer cette variable**.

Attention au schéma du blueprint : une même variable ne peut pas porter `value` **et** `sync` à la fois (« cannot simultaneously specify fields value and sync »), et Render refuse alors tout le blueprint. Pour une valeur à saisir dans le tableau de bord, écrire `sync: false` **seul** ; pour une variable optionnelle, mieux vaut ne pas la déclarer du tout.

**Koyeb (carte exigée).** App → Deploy from GitHub, **Root directory : `backend`**, Dockerfile `backend/Dockerfile`. Instance `free`, région européenne, **service port `8080`** et variable `PORT=8080` (figer les deux évite tout décalage avec le port attribué), health check `/api/health` avec 30 s de délai initial — les migrations tournent avant l'écoute.

### 4. Variables d'environnement du service

| Variable | Valeur pour une démo publique | Rôle |
|---|---|---|
| `DATABASE_URL` | URI directe Neon | connexion PostgreSQL |
| `JWT_SECRET` | `openssl rand -base64 48` | signature des jetons |
| `JWT_REFRESH_SECRET` | une seconde valeur aléatoire | rotation des sessions |
| `PORT` | ne rien fixer sur Render | Render injecte `PORT=10000` que l'application respecte ; Koyeb demande `PORT=8080` plus le port de service correspondant |
| `CORS_ORIGIN` | `https://frontend-neon-two-70.vercel.app` | origines autorisées ; ajouter `https://apresmonbac.bj` séparé par une virgule le jour où le domaine propre pointe vers le front |
| `TRUST_PROXY` | `true` | Render et Koyeb terminent le TLS : la limitation des tentatives voit l'IP du client |
| `NODE_ENV` | `preview` | **pas** `production` : voir avertissements |
| `EDUCMASTER_MODE` | `fictif` | annuaire local, l'API EducMaster n'étant pas encore ouverte |
| `GUIDO_API_URL`, `GUIDO_API_KEY` | ceux du service Guido | conseiller pédagogique |
| `GUIDO_ALLOW_INSECURE_HTTP` | ne rien mettre | dérogation de développement local uniquement ; hors `http://localhost`, le service refuse un `GUIDO_API_URL` non chiffré et rend 503 |
| `MINIO_*` | laissés vides | l'upload Admin répond 503, le reste de l'API fonctionne |

### 5. Vérifier après déploiement

```bash
curl https://<service>.onrender.com/api/health                 # status ok, database ok, commit <7 caractères>
curl "https://<service>.onrender.com/api/filiere?recherche=genie"   # renvoie « Mathématiques » : unaccent est actif
curl -X POST https://<service>.onrender.com/api/auth/identification \
  -H 'Content-Type: application/json' \
  -d '{"identifiant":"DEMO-3E-0001","motDePasse":"Demo2026!"}'       # 200 + un jeton ; `/api/auth/login` n'existe pas, 404
```

Le champ `commit` vient de `RENDER_GIT_COMMIT`, que Render injecte à l'exécution : c'est lui qui prouve que
l'image en ligne est bien celle du dernier push. `uptimeSeconds` ne le dit pas — le compteur repart à zéro au
réveil d'un service gratuit comme après un redéploiement. Hors Render la variable est absente, donc le champ
aussi.

Enfin, tester une connexion côté frontend avec un compte du seed de démonstration (mot de passe `Demo2026!`).

### 6. Avertissements avant de partager l'URL

- **Ce n'est pas une mise en production.** `EDUCMASTER_MODE=fictif` est refusé dès que `NODE_ENV=production` ([educmaster.service.ts:38](file:///C:/Users/Lenovo/Team_D_MESRS_repo/Mon-Orientation/backend/src/educmaster/educmaster.service.ts#L38)), et avec `EDUCMASTER_MODE=api` la connexion élève renvoie 503 ([educmaster.service.ts:51](file:///C:/Users/Lenovo/Team_D_MESRS_repo/Mon-Orientation/backend/src/educmaster/educmaster.service.ts#L51)). Aucun accès élève n'est donc possible tant que l'API EducMaster n'est pas branchée ; les comptes internes (Admin, DGES) passent par `/api/auth/personnel` et fonctionnent dans les deux modes.
- **Swagger est exposé** dès que `NODE_ENV` est différent de `production` ([main.ts:56](file:///C:/Users/Lenovo/Team_D_MESRS_repo/Mon-Orientation/backend/src/main.ts#L56)) : la documentation de l'API est publique sur `/api/docs`. `ENABLE_SWAGGER` ne peut que l'ajouter, pas le retirer hors production.
- **Guido n'est pas branché sur Render, et ne doit pas l'être en HTTP clair.** L'endpoint fourni (`13.140.158.110:8010`) ne sert que du HTTP : depuis le retrait de `GUIDO_ALLOW_INSECURE_HTTP` de `render.yaml`, y pointer l'API renvoie 503 au lieu de faire partir les conversations des élèves en clair. Le brancher suppose un endpoint en HTTPS, ou une dérogation explicitement décidée et assumée.
- **Médias.** Si vous reprenez Supabase Storage en lieu et place de MinIO, l'URL fabriquée est `<MINIO_PUBLIC_URL>/<bucket>/<clé>` ([media.service.ts:35](file:///C:/Users/Lenovo/Team_D_MESRS_repo/Mon-Orientation/backend/src/media/media.service.ts#L35)), d'où `MINIO_ENDPOINT=<ref>.storage.supabase.co`, `MINIO_PORT=443`, `MINIO_USE_SSL=true`, `MINIO_PUBLIC_URL=https://<ref>.storage.supabase.co/storage/v1/object/public`, et un bucket dont seule la préfixe `uploads/filieres/` est en lecture anonyme.
- **Secrets.** `backend/.env` reste hors Git (déjà ignoré) et hors de l'image (`backend/.dockerignore` l'exclut) ; les valeurs vont uniquement dans Secrets Koyeb.
- Les migrations ajoutées ensuite sont rejouées automatiquement au démarrage (`CMD` du Dockerfile), aucun déploiement manuel de la base n'est nécessaire après le premier seed.

### 7. Variante Railway (essai gratuit sans carte bancaire)

`backend/railway.json` déclare le build Dockerfile et le health check `/api/health`. Railway signale ce format (Config-as-Code) **déprécié et honoré jusqu'au 1ᵉʳ décembre 2026**, au profit d'un fichier `.railway/railway.ts` : pour une démo courte, le fichier actuel suffit. À retenir aussi : Railway injecte lui-même `PORT`, donc ne pas fixer cette variable ici.

1. `npx @railway/cli@latest login` (autorisation navigateur), puis `railway init` depuis `backend/` pour créer le projet.
2. Dans le tableau de bord, **Add → PostgreSQL** : l'essai donne 0,5 Go de stockage de volume, largement assez pour le référentiel.
3. `railway up` depuis `backend/` : l'image est construite avec Docker puis poussée.
4. Variables du service : celles du tableau de l'étape 4, **sauf `PORT`**, et `DATABASE_URL` réglée sur la référence `${{ Postgres.DATABASE_URL }}`.
5. Base privée : `npx @railway/cli@latest connect` ouvre un tunnel local et affiche une URL de connexion ; avec cette URL en variable d'environnement, jouer `npx prisma migrate deploy`, `npx prisma generate`, `npm run prisma:seed` puis `npm run prisma:seed:demo` depuis le poste. (L'extension `unaccent`, créée par la migration `20260914000931_catalogue_favoris`, est installable sur Railway ; si `CREATE EXTENSION` est refusé, prendre le service PostgreSQL classique plutôt qu'une instance serverless.)
6. `Settings → Networking → Generate domain` donne `https://<service>.up.railway.app` : à reporter dans `CORS_ORIGIN` et dans `NEXT_PUBLIC_API_URL` côté Vercel, puis redéployer le front.

**Durée de vie** : l'essai dure 30 jours ou 5 $ de consommation (environ un mois pour cette API), puis le plan Free alloue 1 $ par mois — le service se coupe dès que le crédit est épuisé. Cette voie convient à une démonstration de quelques semaines (soutenance, revue client), pas à une exploitation continue. La migration des données vers Neon le moment venu ne demande que de changer `DATABASE_URL`.

### 8. Et si aucune de ces voies ne convient

Vercel serverless demande d'adapter NestJS en fonction sans serveur et de passer Prisma par un pooler. Pour une exploitation durable, hors démonstration, le `docker-compose.yml` à la racine du dépôt fournit déjà PostgreSQL 16 : il manque alors un hôte payant à quelques euros par mois et un MinIO pour les médias.
