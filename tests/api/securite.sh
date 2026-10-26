#!/bin/bash
source "$(dirname "$0")/../lib.sh"
# /auth/identification est limité à 5 tentatives par (IP, identifiant) et par minute
# (throttler-identifiant.guard.ts). Sans nonce, relancer la suite dans la minute bloquait en 429
# dès la troisième requête, et l'élève de test n'était jamais créé : tout le reste tombait en 401.
SUF=$(node -e 'console.log(Date.now().toString(36).slice(-8))')
NIP_A="TEST-B1-A-$SUF"; NIP_B="TEST-B1-B-$SUF"; NIP_Z="TEST-B1-ZZZ-$SUF"
EM_A="EM-$NIP_A"; EM_B="EM-$NIP_B"
THROTTLE="throttle-$SUF@test-b1.bj"; AUTRE="autre-$SUF@test-b1.bj"
ADM="admin-$SUF@test-b1.bj"; DGES="dges-$SUF@test-b1.bj"
nettoyer() { $PSQL <<SQL
delete from utilisateurs where nip like 'TEST-B1-%' or email like '%@test-b1.bj';
delete from apprenants where nip like 'TEST-B1-%';
SQL
}

curl -s -o /dev/null --retry 30 --retry-all-errors --retry-delay 1 --max-time 3 $A/docs
nettoyer
$PSQL <<SQL
insert into apprenants (nip, numero_educmaster, nom, prenom, date_naissance, sexe, departement, commune, updated_at) values
 ('$NIP_A','$EM_A','Test','Alice','2011-04-15','F','Littoral','Cotonou', now()),
 ('$NIP_B','$EM_B','Test','Bob','2010-02-01','M','Borgou','Parakou', now());
-- Deux comptes de personnels portant le même mot de passe que celui du seed : les sondeurs de rôle
-- passent par eux au lieu de « admin@monorientation.bj » et « dges.demo@… », dont la limite de 5
-- tentatives par identifiant et par minute finirait par bloquer à force de relancer la suite.
insert into utilisateurs (id, email, nom, prenom, hash_mot_de_passe, role, actif, updated_at)
select gen_random_uuid()::text, x.email, 'Test', x.prenom, h.hash_mot_de_passe, x.role, true, now()
from (select '$ADM' as email, 'Teste' as prenom, 'ADMIN'::"Role" as role
      union all select '$DGES', 'Konkoyo', 'DGES') x
cross join (select hash_mot_de_passe from utilisateurs where email = 'admin@monorientation.bj') h;
SQL

echo "── Identification (EducMaster, sans inscription)"
check "élève, date de naissance incorrecte → 401" 401 $(req POST /auth/identification "" "{\"identifiant\":\"$NIP_A\",\"motDePasse\":\"2011-04-16\"}")
check "élève inconnu → 401" 401 $(req POST /auth/identification "" "{\"identifiant\":\"$NIP_Z\",\"motDePasse\":\"2011-04-15\"}")
check "élève, sans mot de passe → 400" 400 $(req POST /auth/identification "" "{\"identifiant\":\"$NIP_A\"}")
check "élève, 1re identification → 200 (le compte est créé)" 200 $(req POST /auth/identification "" "{\"identifiant\":\"$NIP_A\",\"motDePasse\":\"2011-04-15\"}")
TA=$(jget j.accessToken); RA=$(jget j.refreshToken)
check "  son dossier est rattaché au compte créé" "$NIP_A" "$(req GET /auth/moi "$TA" >/dev/null; jget 'j.apprenant?.nip')"
check "élève, identification suivante → 200" 200 $(req POST /auth/identification "" "{\"identifiant\":\"$NIP_A\",\"motDePasse\":\"2011-04-15\"}")
check "élève, par son numéro EducMaster → 200" 200 $(req POST /auth/identification "" "{\"identifiant\":\"$EM_B\",\"motDePasse\":\"2010-02-01\"}")
check "personnel refusé sur l'identification EducMaster → 401" 401 $(req POST /auth/identification "" "{\"identifiant\":\"$ADM\",\"motDePasse\":\"admin123\"}")
check "élève refusé sur l'accès des personnels → 401" 401 $(req POST /auth/personnel "" "{\"identifiant\":\"$NIP_A\",\"motDePasse\":\"2011-04-15\"}")
check "parent, par l'adresse de son compte → 200" 200 $(req POST /auth/identification "" '{"identifiant":"parent.demo@monorientation.bj","motDePasse":"Demo2026!"}')
TP=$(jget j.accessToken); PID=$(jget j.user.id)

echo "── Accès élève"
check "élève → son dossier" 200 $(req GET /apprenant/$NIP_A "$TA")
check "élève → dossier d'un autre → 403" 403 $(req GET /apprenant/$NIP_B "$TA")
check "élève → notes d'un autre → 403" 403 $(req GET /apprenant/$NIP_B/notes "$TA")
check "élève → recommandations d'un autre → 403" 403 $(req GET /orientation/$NIP_B/recommandations "$TA")
check "élève → chat d'un autre → 403" 403 $(req POST /conseiller/$NIP_B/chat "$TA" '{"message":"bonjour"}')
check "élève → stats nationales → 403" 403 $(req GET /stats/national "$TA")
check "élève → explication inexistante/étrangère → 404" 404 $(req GET /orientation/$NIP_A/explain/00000000-0000-0000-0000-000000000000 "$TA")
check "chat message vide → 400" 400 $(req POST /conseiller/$NIP_A/chat "$TA" '{"message":""}')
check "chat : conversation inconnue → 404 (sans appeler le modèle)" 404 $(req POST /conseiller/$NIP_A/chat "$TA" '{"message":"bonjour","conversationId":"3f1c2b9a-6d4e-4f8a-9b7c-1a2b3c4d5e6f"}')
check "sans jeton → 401" 401 $(req GET /apprenant/$NIP_A "")
check "/auth/moi élève → dossier rattaché" 200 $(req GET /auth/moi "$TA"); check "  moi.apprenant.nip" "$NIP_A" "$(jget j.apprenant?.nip)"

echo "── Accès parent"
check "parent non rattaché → 403" 403 $(req GET /apprenant/$NIP_A "$TP")
# Sans compte parent récupéré, $PID est vide : l'insertion échouait avec une erreur de clé étrangère
# peu lisible et les quatre tests suivants tombaient sans que l'on sache pourquoi.
if [ -z "$PID" ]; then
  echo "✘ rattachement du parent — impossible : aucun identifiant de compte dans la réponse d'identification"
  ko=$((ko+4))
else
  $PSQL -c "insert into parent_apprenant (id, parent_user_id, apprenant_nip, relation) values (gen_random_uuid(), '$PID', '$NIP_A', 'Père');"
  check "parent rattaché → dossier de l'enfant" 200 $(req GET /apprenant/$NIP_A "$TP")
  check "parent → autre élève → 403" 403 $(req GET /apprenant/$NIP_B "$TP")
  check "/auth/moi parent → enfants" 200 $(req GET /auth/moi "$TP"); check "  moi.enfants contient l'élève" true "$(js 'return (j.enfants||[]).some(e=>e.nip==="'$NIP_A'")')"
fi

echo "── Accès admin"
# Le compte du seed est vérifié en base, pas par HTTP : chaque tentative consomme un des cinq droits
# de l'identifiant sur la minute, et « admin@monorientation.bj » est aussi utilisé par les tests e2e.
ADM_SEED=$( { $PSQL -t <<SQL
select count(*) from utilisateurs where email='admin@monorientation.bj' and role='ADMIN';
SQL
} | tr -dc '0-9')
check "seed : compte admin présent" 1 "$ADM_SEED"
check "admin connexion" 200 $(req POST /auth/personnel "" "{\"identifiant\":\"$ADM\",\"motDePasse\":\"admin123\"}"); TADM=$(jget j.accessToken)
check "dges connexion" 200 $(req POST /auth/personnel "" "{\"identifiant\":\"$DGES\",\"motDePasse\":\"admin123\"}"); TDGES=$(jget j.accessToken)
check "admin → dossier élève" 200 $(req GET /apprenant/$NIP_B "$TADM")
check "admin → NIP inexistant → 404" 404 $(req GET /apprenant/INCONNU-$SUF "$TADM")
# @Roles('DGES') sur tout le contrôleur stats : l'ADMIN n'y a pas accès, même si la page /stats du
# front ouvre sa route aux deux rôles — l'incohérence est documentée ici plutôt que masquée.
check "admin → stats nationales → 403 (réservé DGES)" 403 $(req GET /stats/national "$TADM")
check "dges → stats nationales" 200 $(req GET /stats/national "$TDGES")

echo "── Jetons"
check "refresh → nouvelle paire" 200 $(req POST /auth/refresh "" "{\"refreshToken\":\"$RA\"}"); RA2=$(jget j.refreshToken)
check "réutiliser l'ancien refresh → 401 (rotation)" 401 $(req POST /auth/refresh "" "{\"refreshToken\":\"$RA\"}")
check "déconnexion sans jeton → 401" 401 $(req POST /auth/deconnexion "")
check "déconnexion élève" 200 $(req POST /auth/deconnexion "$TA")
check "refresh après déconnexion → 401" 401 $(req POST /auth/refresh "" "{\"refreshToken\":\"$RA2\"}")

echo "── Limitation des tentatives"
for i in 1 2 3 4 5; do req POST /auth/identification "" "{\"identifiant\":\"$THROTTLE\",\"motDePasse\":\"x\"}" >/dev/null; done
check "6e échec pour le même identifiant → 429" 429 $(req POST /auth/identification "" "{\"identifiant\":\"$THROTTLE\",\"motDePasse\":\"x\"}")
check "autre identifiant, même IP → 401 (pas bloqué)" 401 $(req POST /auth/identification "" "{\"identifiant\":\"$AUTRE\",\"motDePasse\":\"x\"}")

echo "── En-têtes de sécurité"
check "helmet X-Content-Type-Options" nosniff "$(curl -sI $A/filiere | grep -i '^x-content-type-options' | awk '{print $2}' | tr -d '\r')"

nettoyer
bilan
