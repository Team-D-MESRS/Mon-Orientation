#!/bin/bash
source "$(dirname "$0")/../lib.sh"
# Élèves et parents : identifiants EducMaster. Personnels du ministère : compte interne.
jeton() { req POST /auth/identification "" "{\"identifiant\":\"$1\",\"motDePasse\":\"${2:-Demo2026!}\"}" >/dev/null; js 'return j.accessToken'; }
personnel() { req POST /auth/personnel "" "{\"identifiant\":\"$1\",\"motDePasse\":\"${2:-Demo2026!}\"}" >/dev/null; js 'return j.accessToken'; }
id_filiere() { curl -s "$A/filiere?search=$1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log((j.items.find(f=>f.code===process.argv[1])||j.items[0]).id)})' "$1"; }
# Fiche masquée (série générale) : absente des listes, son id vient des filtres du catalogue
id_serie() { curl -s "$A/filiere/filtres" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).series.find(x=>x.serie===process.argv[1]).filiereId))' "$1"; }
# Établissement dispensant la (ou les deux) filière(s) donnée(s), résolu par code (fiche unique d'inscription)
id_etablissement() { curl -s "$A/filiere/etablissements?filiere1=$2${3:+&filiere2=$3}" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log((j.find(e=>e.code===process.argv[1])||{}).id)})' "$1"; }
# 36 réponses au test RIASEC (6 par dimension R/I/A/S/E/C) : $1 = dimensions à valoriser (ex. "R,E"), séparées par virgule.
riasec_json() { node -e '
const dims = { R: 6, I: 6, A: 6, S: 6, E: 6, C: 6 };
const prefixes = { R: "r", I: "i", A: "a", S: "s", E: "e", C: "c" };
const hautes = new Set((process.argv[1] || "").split(",").filter(Boolean));
const items = [];
for (const [code, n] of Object.entries(dims)) for (let i = 1; i <= n; i++) items.push({ id: prefixes[code] + i, valeur: hautes.has(code) ? 5 : 2 });
console.log(JSON.stringify(items));
' "$1"; }
reinitialiser() { $PSQL <<SQL
delete from preferences where apprenant_nip like 'DEMO-%';
delete from recommandations where apprenant_nip like 'DEMO-%';
delete from utilisateurs where nip = 'DEMO-4E-0001';
-- Decouverte est rattachée à l'apprenant, pas au compte : la suppression ci-dessus ne l'efface pas.
-- Sans ça, un questionnaire rempli par ailleurs (e2e) fait mentir « pas de questionnaire rempli ».
delete from decouvertes where apprenant_nip = 'DEMO-4E-0001';
SQL
}

curl -s -o /dev/null --retry 30 --retry-all-errors --retry-delay 1 --max-time 3 $A/docs
reinitialiser
TF=$(jeton DEMO-3E-0001); TK=$(jeton DEMO-TLE-0001); TP=$(jeton parent.demo@monorientation.bj); TD=$(personnel dges.demo@monorientation.bj)
F3=$(id_filiere BAC-F3); G2=$(id_filiere BAC-G2); ELEC=$(id_filiere DTM-LTP-ELEC); MED=$(id_filiere UNIV-FSS-MEDECINE); MASQUEE=$(id_serie D)
ENEAM=$(id_filiere UNIV-ENEAM-GESTION); EPAC=$(id_filiere UNIV-EPAC-GC)
# LTP Coulibaly (Cotonou) dispense F3 et G2 ; LTP Tchaourou dispense F3 mais pas G2 (fiche unique : rejeté)
COULIBALY=$(id_etablissement LTP-COULIBALY "$F3" "$G2"); TCHAOUROU=$(id_etablissement LTP-TCHAOUROU "$F3")
echo "jetons: F=${TF:0:8}… K=${TK:0:8}… P=${TP:0:8}… D=${TD:0:8}… | filières F3=${F3:0:8} G2=${G2:0:8} ELEC=${ELEC:0:8} MED=${MED:0:8} | établ. Coulibaly=${COULIBALY:0:8}"

echo "── Profil et bilan"
check "Fatou → son profil" 200 $(req GET /apprenant/DEMO-3E-0001 "$TF")
check "  classe" TROISIEME "$(js 'return j.palier')"
check "  moyenne générale" 13.24 "$(js 'return j.bilan.moyenneGenerale')"
check "  point fort Mathématiques" true "$(js 'return j.bilan.forces.includes("Mathématiques")')"
check "  notes brutes non exposées dans le profil" true "$(js 'return j.notes===undefined && j.utilisateurId===undefined')"
check "parent → /auth/moi enfant avec classe" 200 $(req GET /auth/moi "$TP"); check "  enfants[0].palier" TROISIEME "$(js 'return j.enfants[0]?.palier')"

echo "── Moteur (3e)"
check "Fatou → calcul" 201 $(req POST /orientation/DEMO-3E-0001/calcul "$TF")
check "  5 pistes" 5 "$(js 'return j.length')"
check "  toutes accessibles après le BEPC" true "$(js 'return j.every(r=>r.filiere.niveauAcces==="APRES_BEPC")')"
check "  au plus 2 par type" true "$(js 'const c={};j.forEach(r=>c[r.filiere.type]=(c[r.filiere.type]||0)+1);return Object.values(c).every(n=>n<=2)')"
check "  chaque piste est expliquée" true "$(js 'return j.every(r=>Array.isArray(r.criteres)&&r.criteres.length>0)')"
echo "  → $(js 'return j.map(r=>r.filiere.code+" "+r.score).join(" | ")')"

echo "── Moteur (Terminale D)"
check "Koffi → calcul" 201 $(req POST /orientation/DEMO-TLE-0001/calcul "$TK")
check "  toutes accessibles après le bac" true "$(js 'return j.every(r=>r.filiere.niveauAcces==="APRES_BAC")')"
check "  toutes admettent la série D (séries officielles du guide du MESRS)" true "$(js 'return j.every(r=>(r.filiere.seriesAdmises||[]).includes("D")||(r.filiere.seriesAdmises||[]).includes("Toutes séries"))')"
check "  au plus 2 par établissement" true "$(js 'const c={};j.forEach(r=>c[r.filiere.etablissementId]=(c[r.filiere.etablissementId]||0)+1);return Object.values(c).every(n=>n<=2)')"
echo "  → $(js 'return j.map(r=>r.filiere.code+" "+r.score).join(" | ")')"

echo "── Historique des notes (de la 6e au palier actuel, + BEPC/BAC si déjà passés)"
check "Koffi → historique" 200 $(req GET /apprenant/DEMO-TLE-0001/notes/historique "$TK")
check "  8 onglets (6e à Tle + BEPC)" 8 "$(js 'return j.length')"
check "  ordre chronologique" "SIXIEME,CINQUIEME,QUATRIEME,TROISIEME,BEPC,SECONDE,PREMIERE,TERMINALE" "$(js 'return j.map(e=>e.cle).join(",")')"
check "  BEPC est un examen, pas une année" examen "$(js 'return j.find(e=>e.cle==="BEPC").type')"
check "  5e a 2 périodes (établissement à semestres)" 2 "$(js 'return j.find(e=>e.cle==="CINQUIEME").nombrePeriodes')"
check "  3e a 3 périodes (trimestres)" 3 "$(js 'return j.find(e=>e.cle==="TROISIEME").nombrePeriodes')"
check "Fatou → historique" 200 $(req GET /apprenant/DEMO-3E-0001/notes/historique "$TF")
check "  4 onglets (6e à 3e, pas de BEPC jamais transmis)" 4 "$(js 'return j.length')"
check "  pas d'onglet BEPC" false "$(js 'return j.some(e=>e.cle==="BEPC")')"

echo "── Questionnaire de découverte : test RIASEC (lot 5, refondu le 18/09)"
$PSQL <<SQL
delete from recommandations where apprenant_nip like 'TEST-LOT5-%';
delete from decouvertes where apprenant_nip like 'TEST-LOT5-%';
delete from notes where apprenant_nip like 'TEST-LOT5-%';
delete from utilisateurs where nip like 'TEST-LOT5-%';
delete from apprenants where nip like 'TEST-LOT5-%';
insert into apprenants (nip, nom, prenom, date_naissance, sexe, departement, commune, palier, updated_at) values
 ('TEST-LOT5-A','Test','Découverte','2011-06-01','F','Littoral','Cotonou','TROISIEME', now());
SQL
TA=$(jeton TEST-LOT5-A 2011-06-01)
check "avant remplissage : rien" 200 $(req GET /apprenant/TEST-LOT5-A/decouverte "$TA"); check "  corps vide (rien à lire)" true "$([ -s "$BODY" ] && echo false || echo true)"

echo "── Saisie des vœux sans découverte : aucun verrou serveur (retiré le 19/09)"
# Le moteur dégrade volontairement sans découverte (critère intérêt neutre) plutôt que de refuser.
# Ce qui reste garanti ici : le contrat du corps s'applique, un objet vide est refusé.
check "vœux sans corps → 400 (pas de verrou 403 sur la découverte)" 400 $(req POST /apprenant/TEST-LOT5-A/preferences "$TA" '{}')

echo "── Validation du test RIASEC"
check "réponse hors énumération (apresCollege) → 400" 400 $(req POST /apprenant/TEST-LOT5-A/decouverte "$TA" "{\"reponses\":{\"riasec\":$(riasec_json ''),\"metierEnvisage\":null,\"apresCollege\":\"BOF\",\"styleTravail\":\"MIXTE\",\"statut\":\"INDECIS\",\"dureeEtudes\":\"PEU_IMPORTE\",\"priorites\":[],\"internat\":\"INDECIS\",\"mobiliteDepartement\":\"INDECIS\"}}")
check "id de question RIASEC inconnu → 400" 400 $(req POST /apprenant/TEST-LOT5-A/decouverte "$TA" '{"reponses":{"riasec":[{"id":"z99","valeur":3}],"metierEnvisage":null,"apresCollege":"INDECIS","styleTravail":"MIXTE","statut":"INDECIS","dureeEtudes":"PEU_IMPORTE","priorites":[],"internat":"INDECIS","mobiliteDepartement":"INDECIS"}}')
check "valeur RIASEC hors 1-10 → 400" 400 $(req POST /apprenant/TEST-LOT5-A/decouverte "$TA" '{"reponses":{"riasec":[{"id":"r1","valeur":11}],"metierEnvisage":null,"apresCollege":"INDECIS","styleTravail":"MIXTE","statut":"INDECIS","dureeEtudes":"PEU_IMPORTE","priorites":[],"internat":"INDECIS","mobiliteDepartement":"INDECIS"}}')
check "test RIASEC incomplet → 400" 400 $(req POST /apprenant/TEST-LOT5-A/decouverte "$TA" '{"reponses":{"riasec":[{"id":"r1","valeur":5}],"metierEnvisage":null,"apresCollege":"INDECIS","styleTravail":"MIXTE","statut":"INDECIS","dureeEtudes":"PEU_IMPORTE","priorites":[],"internat":"INDECIS","mobiliteDepartement":"INDECIS"}}')
check "parent (accès à Fatou) ne remplit pas pour elle → 403" 403 $(req POST /apprenant/DEMO-3E-0001/decouverte "$TP" "{\"reponses\":{\"riasec\":$(riasec_json ''),\"metierEnvisage\":null,\"apresCollege\":\"INDECIS\",\"styleTravail\":\"MIXTE\",\"statut\":\"INDECIS\",\"dureeEtudes\":\"PEU_IMPORTE\",\"priorites\":[],\"internat\":\"INDECIS\",\"mobiliteDepartement\":\"INDECIS\"}}")
REPONSES="{\"riasec\":$(riasec_json 'R'),\"metierEnvisage\":\"Technicienne agricole\",\"apresCollege\":\"TECHNIQUE\",\"styleTravail\":\"MANUEL\",\"statut\":\"SALARIE\",\"dureeEtudes\":\"COURTE\",\"priorites\":[\"REVENU\"],\"internat\":\"NON\",\"mobiliteDepartement\":\"OUI\"}"
check "élève remplit son questionnaire (dominante Réaliste) → 201" 201 $(req POST /apprenant/TEST-LOT5-A/decouverte "$TA" "{\"reponses\":$REPONSES}")
check "  affinité agriculture au maximum (domaine associé à Réaliste)" 1 "$(js 'return j.affinites.AGRICULTURE')"
check "après remplissage : réponses relues à l'identique" Technicienne\ agricole "$(req GET /apprenant/TEST-LOT5-A/decouverte "$TA" >/dev/null; js 'return j.reponses.metierEnvisage')"
check "calcul → pistes" 201 $(req POST /orientation/TEST-LOT5-A/calcul "$TA")
check "  chaque piste porte un critère intérêt" true "$(js 'return j.every(r=>r.criteres.some(c=>c.critere==="interet"))')"
check "  au moins une piste agricole valorisée par l'intérêt" true "$(js 'return j.some(r=>r.filiere.code.startsWith("DTM-LTA-")&&r.criteres.find(c=>c.critere==="interet").points>0)')"
$PSQL <<SQL
delete from recommandations where apprenant_nip like 'TEST-LOT5-%';
delete from decouvertes where apprenant_nip like 'TEST-LOT5-%';
delete from notes where apprenant_nip like 'TEST-LOT5-%';
delete from utilisateurs where nip like 'TEST-LOT5-%';
delete from apprenants where nip like 'TEST-LOT5-%';
SQL

echo "── Condition officielle par matière (lot 4 : paire, pas une moyenne)"
$PSQL <<SQL
delete from recommandations where apprenant_nip like 'TEST-LOT4-%';
delete from notes where apprenant_nip like 'TEST-LOT4-%';
delete from utilisateurs where nip like 'TEST-LOT4-%';
delete from apprenants where nip like 'TEST-LOT4-%';
insert into apprenants (nip, nom, prenom, date_naissance, sexe, departement, commune, palier, updated_at) values
 ('TEST-LOT4-A','Test','Paire échouée','2011-01-01','F','Littoral','Cotonou','TROISIEME', now()),
 ('TEST-LOT4-B','Test','Paire remplie','2011-01-01','M','Littoral','Cotonou','TROISIEME', now());
insert into notes (id, apprenant_nip, matiere, note, bareme, trimestre, annee_scolaire) values
 (gen_random_uuid(),'TEST-LOT4-A','Mathématiques',14,20,1,'2025-2026'), (gen_random_uuid(),'TEST-LOT4-A','PCT',7,20,1,'2025-2026'),
 (gen_random_uuid(),'TEST-LOT4-B','Mathématiques',14,20,1,'2025-2026'), (gen_random_uuid(),'TEST-LOT4-B','PCT',12,20,1,'2025-2026');
SQL
TA=$(jeton TEST-LOT4-A 2011-01-01); TB=$(jeton TEST-LOT4-B 2011-01-01)
check "14 en Maths, 7 en PCT (moyenne 10,5 ≥ 10) → calcul" 201 $(req POST /orientation/TEST-LOT4-A/calcul "$TA")
check "  aucun DTM ou bac industriel (paire Maths+PCT non remplie sur PCT)" true "$(js 'return !j.some(r=>/^(DTM-LTP-|BAC-F)/.test(r.filiere.code)&&!r.filiere.code.startsWith("DTM-LTP-ACCUEIL"))')"
check "14 en Maths, 12 en PCT (paire remplie) → calcul" 201 $(req POST /orientation/TEST-LOT4-B/calcul "$TB")
check "  un DTM ou bac industriel proposé, condition confirmée" true "$(js 'return j.some(r=>/^(DTM-LTP-|BAC-F)/.test(r.filiere.code)&&!r.filiere.code.startsWith("DTM-LTP-ACCUEIL")&&r.criteres.some(c=>c.critere==="condition"&&!c.alerte&&c.detail.includes("PCT")))')"
$PSQL <<SQL
delete from recommandations where apprenant_nip like 'TEST-LOT4-%';
delete from notes where apprenant_nip like 'TEST-LOT4-%';
delete from utilisateurs where nip like 'TEST-LOT4-%';
delete from apprenants where nip like 'TEST-LOT4-%';
SQL

echo "── Vœux (3e : fiche unique d'inscription — 2 choix de spécialité + 1 établissement qui les dispense tous deux)"
check "vœux avec une filière du supérieur (3e) → 400" 400 $(req POST /apprenant/DEMO-3E-0001/preferences "$TF" "{\"filiereId1\":\"$MED\"}")
check "vœu sur une fiche masquée (bac général) → 400" 400 $(req POST /apprenant/DEMO-3E-0001/preferences "$TF" "{\"filiereId1\":\"$MASQUEE\"}")
check "vœux en double → 400" 400 $(req POST /apprenant/DEMO-3E-0001/preferences "$TF" "{\"filiereId1\":\"$F3\",\"filiereId2\":\"$F3\"}")
check "3e choix en 3e → 400 (la fiche unique n'en retient que 2)" 400 $(req POST /apprenant/DEMO-3E-0001/preferences "$TF" "{\"filiereId1\":\"$F3\",\"filiereId2\":\"$G2\",\"filiereId3\":\"$ELEC\"}")
check "identifiant invalide → 400" 400 $(req POST /apprenant/DEMO-3E-0001/preferences "$TF" '{"filiereId1":"pas-un-uuid"}')
check "parent ne saisit pas les vœux → 403" 403 $(req POST /apprenant/DEMO-3E-0001/preferences "$TP" "{\"filiereId1\":\"$F3\"}")
check "autre élève → 403" 403 $(req POST /apprenant/DEMO-3E-0001/preferences "$TK" "{\"filiereId1\":\"$F3\"}")
check "établissement qui ne dispense pas les 2 choix → 400" 400 $(req POST /apprenant/DEMO-3E-0001/preferences "$TF" "{\"filiereId1\":\"$F3\",\"filiereId2\":\"$G2\",\"etablissementId\":\"$TCHAOUROU\"}")
check "Fatou enregistre ses 2 choix et son établissement" 201 $(req POST /apprenant/DEMO-3E-0001/preferences "$TF" "{\"filiereId1\":\"$F3\",\"filiereId2\":\"$G2\",\"etablissementId\":\"$COULIBALY\",\"motivation\":\"J'aime les maths\"}")
check "  1er vœu = série F3" BAC-F3 "$(js 'return j[0].filiere1.code')"
check "  pas de 3e vœu (2 choix seulement)" true "$(js 'return j[0].filiereId3===null')"
check "  établissement demandé = LTP Coulibaly" LTP\ Coulibaly "$(js 'return j[0].etablissement.nom')"
check "recommandations recalculées : série F3 marquée 1er choix" true "$(req GET /orientation/DEMO-3E-0001/recommandations "$TF" >/dev/null; js 'return j.some(r=>r.filiere.code==="BAC-F3"&&r.criteres.some(c=>c.critere==="preference"&&c.rang===1))')"

echo "── Vœux (Terminale : 3 choix libres pour l'admission au supérieur, pas la fiche unique — sans établissement)"
check "établissement refusé en terminale → 400" 400 $(req POST /apprenant/DEMO-TLE-0001/preferences "$TK" "{\"filiereId1\":\"$MED\",\"etablissementId\":\"$COULIBALY\"}")
check "Koffi enregistre 3 vœux du supérieur" 201 $(req POST /apprenant/DEMO-TLE-0001/preferences "$TK" "{\"filiereId1\":\"$MED\",\"filiereId2\":\"$ENEAM\",\"filiereId3\":\"$EPAC\"}")
check "  3e choix conservé (pas de restriction à 2 hors de la 3e)" true "$(js 'return !!j[0].filiereId3')"
check "  pas d'établissement (admission au supérieur, pas la fiche unique)" true "$(js 'return j[0].etablissementId===null')"
check "  le 3e vœu est évalué même hors du top" true "$(req GET /orientation/DEMO-TLE-0001/recommandations "$TK" >/dev/null; js 'return j.some(r=>r.criteres.some(c=>c.critere==="preference"&&c.rang===3))')"

echo "── Élève de 4e (1re identification puis pistes)"
check "Adama s'identifie (1re fois : son compte est créé)" 200 $(req POST /auth/identification "" '{"identifiant":"DEMO-4E-0001","motDePasse":"2012-07-08"}')
TA=$(js 'return j.accessToken')
check "Adama → pistes (4e)" 201 $(req POST /orientation/DEMO-4E-0001/calcul "$TA")
check "  aucune piste « vœu » en 4e" true "$(js 'return j.every(r=>!r.criteres.some(c=>c.critere==="preference"))')"
check "  critère intérêt en invitation, sans points (pas de questionnaire rempli)" true "$(js 'return j.every(r=>r.criteres.find(c=>c.critere==="interet").points===0)')"
# 400 : ce qui bloque un élève de 4e, c'est la règle de palier (« la saisie des vœux se fait en 3e et
# en Terminale »), pas un verrou découverte — le `DecouverteCompleteeGuard` est retiré le 19/09 avec le
# mur d'entrée, et le moteur dégrade volontairement sans questionnaire (ligne de contrôle ci-dessus).
check "Adama → vœux en 4e → 400 (règle de palier)" 400 $(req POST /apprenant/DEMO-4E-0001/preferences "$TA" "{\"filiereId1\":\"$F3\"}")

echo "── DGES"
check "DGES → dossier individuel → 403" 403 $(req GET /apprenant/DEMO-3E-0001 "$TD")
check "DGES → stats nationales" 200 $(req GET /stats/national "$TD")

reinitialiser
bilan
