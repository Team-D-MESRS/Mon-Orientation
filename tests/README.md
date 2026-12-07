# Tests de bout en bout

Scripts de vérification contre l'application **lancée en local** (`./start.sh`), sans dépendance à installer.

## Prérequis

1. `./start.sh` en cours (API sur :8080, front sur :3000, PostgreSQL dans le conteneur `mo-postgres`)
2. Données de démonstration : `cd backend && npm run prisma:seed:demo`
3. Pour les tests navigateur : Google Chrome et Node 22. Le harnais cherche l'exécutable aux emplacements usuels (Windows, macOS, Linux) ; `CHROME` sert à forcer un autre chemin, et son contenu est vérifié avant de lancer le navigateur
4. `responsive.mjs` et `connexion.mjs` se connectent aussi en tant qu'administrateur (`admin@monorientation.bj` / `admin123` en dev) : si ce compte n'existe pas encore dans la base, lancer aussi `cd backend && npm run prisma:seed` (upsert, sans danger à rejouer — recrée aussi tout le référentiel de filières si absent)

## Lancer

```bash
bash tests/toutes-les-api.sh        # les cinq suites d'API à la suite, additionnées dans un seul verdict
bash tests/api/securite.sh          # droits d'accès, identification EducMaster, jetons, limitation des tentatives
bash tests/api/admin.sh             # console ADMIN : droits, cycle brouillon → publication, historique, validation des liens de source
bash tests/api/parcours-eleve.sh    # bilan des notes, moteur d'orientation, vœux
node tests/e2e/connexion.mjs        # identification, accès des personnels, session, pages protégées, déconnexion
node tests/e2e/parcours-eleve.mjs   # parcours complet élève / parent / Terminale, captures ordinateur et mobile
bash tests/api/conseiller.sh        # Guido : droits, validation, filet local, historique, limitation (sans appel externe)
(cd backend && npm run test:guido-api) # contrat API via un mock HTTP local (aucun appel au bot réel)
node tests/e2e/conseiller.mjs       # page autonome Guido, accès du header, compatibilité ancienne route, interface élève/parent
bash tests/api/catalogue.sh         # recherche sans accents, filtres, séries du bac, domaines, formations mises de côté
node tests/e2e/catalogue.mjs        # filtres, comparateur, « Et après ce bac ? », partage, impression, cœurs, mobile
node tests/e2e/pied-de-page.mjs     # pages d'information, liens du pied de page (aucun lien mort), pied de page en bas, 404
node tests/e2e/accueil.mjs          # accueil : contenus exacts, recherche, séries, domaines, animations au défilement (et réduites), boutons selon la connexion, mobile
node tests/e2e/responsive.mjs       # débordement horizontal (320 → 1024px), cibles tactiles, en-tête (rôle à 5 liens), menu mobile, orientation paysage — nécessite le compte admin (prisma:seed, pas seulement seed:demo)
bash tests/reinitialiser-demo.sh    # remet la démo à zéro : vœux, recommandations, conversations, formations mises de côté
```

Lancer `reinitialiser-demo.sh` avant `parcours-eleve.mjs` : ce test saisit les vœux de Fatou depuis l'étape 1. Les tests navigateur utilisent tous le port 9333 de Chrome : ils se lancent l'un après l'autre.

`toutes-les-api.sh` attend 60 s entre chaque suite (`PAUSE=0` pour ne pas attendre) : l'identification est limitée à 5 tentatives par minute et par compte — vérifié en provoquant un 429 au 6e essai — et quatre suites se connectent avec `DEMO-3E-0001`. Sans cette pause, la dernière suite échoue sur un 429 qui ne teste rien.

Les captures d'écran sont écrites dans `tests/e2e/captures/` (non versionné). Variables utiles : `API_URL`, `FRONT_URL`, `PG_CONTAINER`, `CHROME` (facultatif), `ADMIN_PASSWORD` (compte admin du seed, `admin123` par défaut en développement).

Les scripts d'API créent leurs propres données de test (préfixe `TEST-B1-`, `TEST-ADM-`, ou un nonce de session) ou réinitialisent les dossiers `DEMO-`, puis nettoient derrière eux.

`tests/api/admin.sh` exige la migration `20261009023000_admin_cms_analytics` (tables `brouillons_admin`, `historique_admin`, `pages_site` et la colonne `etablissements.actif`) : sur une base en retard, `/api/stats/national` répond 500 et la console 404 ou 500. Vérifier avec `(cd backend && npx prisma migrate status)`.

Deux pièges d'environnement, corrigés dans `lib.sh` et à ne pas remettre : le corps JSON doit passer à `curl` par fichier (`--data-binary`), sinon Git Bash le transcode en page de codes Windows et les accents disparaissent ; et tout chemin transmis à `node` doit passer par `cygpath -w`, sinon `/tmp/…` est lu comme `C:\tmp\…`.

## Comptes de démonstration (mot de passe `Demo2026!`)

| Profil | Identifiant | Remarque |
|---|---|---|
| Élève de 3e | `DEMO-3E-0001` (Fatou) | test de découverte déjà rempli, vœux déjà saisis |
| Élève de Terminale D | `DEMO-TLE-0001` (Koffi) | test de découverte déjà rempli, pistes du supérieur |
| Élève de 3e, sans test | `DEMO-3E-0002` (Rachidath) | démo du mur et du test RIASEC pour la fiche unique d'inscription (3e) |
| Élève de Terminale E, sans test | `DEMO-TLE-0002` (Idrissa) | démo du mur et du test RIASEC pour les vœux du supérieur (Terminale) |
| Élève de 1re, sans test | `DEMO-1RE-0001` (Chimène) | sœur de Fatou (même parent) ; démo du mur en 1re, et côté parent du contraste avec un enfant déjà rempli |
| Élève de 4e, sans test | `DEMO-4E-0002` (Serge) | comme Adama, mais avec un compte déjà créé (connexion directe, sans le détour date de naissance) |
| Élève de 4e | `DEMO-4E-0001` (Adama) | sans compte : s'inscrire avec la date de naissance 2012-07-08 |
| Parent | `parent.demo@monorientation.bj` (Moussa) | valide les vœux de Fatou ; suit aussi Chimène (2e enfant, découverte non remplie) |
| DGES | `dges.demo@monorientation.bj` | statistiques |
