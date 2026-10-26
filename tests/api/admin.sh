#!/bin/bash
# Console d'administration : droits, cycle brouillon → publication, historique, validation des payloads.
# Prérequis : migration 20261009023000_admin_cms_analytics appliquée (tables brouillons_admin,
# historique_admin, pages_site), comptes du seed et du seed de démonstration.
source "$(dirname "$0")/../lib.sh"
DEBUT=$(date -u +'%Y-%m-%d %H:%M:%S')
SLUG="test-adm-$(node -e 'console.log(Date.now().toString(36).slice(-6))')"
TITRE_V1="TEST-ADM version 1"
TITRE_V2="TEST-ADM version 2"
TITRE_V3="TEST-ADM version 3"
# Nom de fichier que curl.exe (Windows) comprend : « /tmp/… » ne passe pas dans un argument -F.
FICHIER=$(cygpath -w /tmp/adm-mauvais.bin 2>/dev/null || printf '/tmp/adm-mauvais.bin')
printf 'ceci n est pas une image' > /tmp/adm-mauvais.bin
# Les erreurs de validation sont renvoyées soit à la racine, soit sous message selon le filtre Nest.
champs_en_erreur() { js "return ((j.erreurs || (j.message && j.message.erreurs)) || []).map(function (c) { return c.champ; }).join(',')"; }
nettoyer() { $PSQL <<SQL
delete from historique_admin where created_at >= '$DEBUT';
delete from brouillons_admin where created_at >= '$DEBUT';
delete from pages_site where slug = '$SLUG';
SQL
}
connexion() { req POST /auth/identification "" "{\"identifiant\":\"$1\",\"motDePasse\":\"$2\"}" >/dev/null; jget j.accessToken; }
personnel() { req POST /auth/personnel "" "{\"identifiant\":\"$1\",\"motDePasse\":\"$2\"}" >/dev/null; jget j.accessToken; }
page() { printf '{"slug":"%s","titre":"%s","intro":"Présentation de test","sections":[{"titre":"Un titre de section","paragraphes":["Un paragraphe de test"],"lienLabel":"Guide","lienUrl":"/guide"}]}' "$SLUG" "$1"; }

curl -s -o /dev/null --retry 30 --retry-all-errors --retry-delay 1 --max-time 3 "$A/docs"
nettoyer
TADM=$(personnel admin@monorientation.bj admin123)
TA=$(connexion DEMO-3E-0001 'Demo2026!')
TD=$(personnel dges.demo@monorientation.bj 'Demo2026!')
[ -n "$TADM" ] && [ -n "$TA" ] && [ -n "$TD" ] || { echo "Comptes absents : lancer npm run prisma:seed puis npm run prisma:seed:demo"; exit 1; }

echo "── Droits : la console est réservée à ADMIN"
check "sans jeton → 401" 401 $(req GET /admin/resume "")
check "élève → 403" 403 $(req GET /admin/resume "$TA")
check "DGES → 403 (l'observatoire a ses propres routes)" 403 $(req GET /admin/resume "$TD")
check "admin → résumé" 200 $(req GET /admin/resume "$TADM")
check "  compteurs seuls, aucun identifiant personnel" true "$(js 'return Object.keys(j).every(function (c) { return typeof j[c] === "number"; }) && !("email" in j) && !("nip" in j)')"

echo "── Inventaire éditable"
check "catalogue, archives comprises" 200 $(req GET /admin/catalogue "$TADM")
check "  au moins une fiche" true "$(js 'return (Array.isArray(j)?j:Object.values(j)).length>0')"
check "établissements et offres" 200 $(req GET /admin/etablissements "$TADM")
check "pages enregistrées" 200 $(req GET /admin/pages "$TADM")
check "brouillons" 200 $(req GET /admin/brouillons "$TADM")
check "historique" 200 $(req GET /admin/historique "$TADM")
check "historique sur un type inconnu → 400" 400 $(req GET "/admin/historique?type=NOT_A_TYPE" "$TADM")

echo "── Validation des payloads, avant toute écriture"
check "slug en majuscules → 400" 400 $(req POST /admin/brouillons "$TADM" '{"type":"PAGE_SITE","payload":{"slug":"MAUVAIS-Slug","titre":"TEST-ADM","sections":[]}}')
check "lien de section en http simple → 400" 400 $(req POST /admin/brouillons "$TADM" '{"type":"PAGE_SITE","payload":{"slug":"test-adm-lien","titre":"TEST-ADM lien","sections":[{"titre":"s","paragraphes":[],"lienUrl":"http://exemple.fr"}]}}')
# Régression du 20/10 : z.string().url() accepte « javascript: » et la fiche catalogue rend cette URL
# dans un <a href>. La console doit la refuser, et le dire champ par champ.
check "source de filière en javascript: → 400" 400 $(req POST /admin/brouillons "$TADM" '{"type":"FILIERE","payload":{"nom":"TEST-ADM source","type":"GENERALE","domaines":[],"sources":[{"libelle":"Canular","url":"javascript:alert(1)","consulteLe":"2026-10-26","officielle":false}]}}')
check "  l'erreur nomme le champ fautif" sources.0.url "$(champs_en_erreur)"
check "source en https → brouillon créé" 201 $(req POST /admin/brouillons "$TADM" '{"type":"FILIERE","payload":{"nom":"TEST-ADM source saine","type":"GENERALE","domaines":[],"sources":[{"libelle":"Officiel","url":"https://mesrs.bj","consulteLe":"2026-10-26","officielle":true}]}}')
B_SAIN=$(jget j.id)
check "  un brouillon rejeté ou non publié n'écrit aucune fiche" 0 "$($PSQL -tA -c "select count(*) from filieres where nom like 'TEST-ADM%';" | tr -dc '0-9')"
check "domaine inconnu dans une filière → 400" 400 $(req POST /admin/brouillons "$TADM" '{"type":"FILIERE","payload":{"nom":"TEST-ADM domaine","type":"GENERALE","domaines":["pas_un_domaine"]}}')

echo "── Cycle brouillon → publication"
check "création" 201 $(req POST /admin/brouillons "$TADM" "{\"type\":\"PAGE_SITE\",\"payload\":$(page "$TITRE_V1")}")
B1=$(jget j.id)
check "  état BROUILLON" BROUILLON "$(jget j.etat)"
check "le site public ignore le brouillon → 404" 404 $(req GET "/contenu-site/$SLUG" "")
check "modification" 200 $(req PATCH "/admin/brouillons/$B1" "$TADM" "{\"payload\":$(page "$TITRE_V2")}")
check "publication" 201 $(req POST "/admin/brouillons/$B1/publier" "$TADM")
PAGE_ID=$($PSQL -tA -c "select id from pages_site where slug='$SLUG';" | head -1)
check "  page passée à PUBLIE" PUBLIE "$($PSQL -tA -c "select statut from pages_site where slug='$SLUG';")"
check "  le brouillon a récupéré l'identifiant de la page" "$PAGE_ID" "$(jget j.cibleId)"
check "lecture publique" 200 $(req GET "/contenu-site/$SLUG" "")
check "  titre publié = titre de la version modifiée" "$TITRE_V2" "$(jget j.titre)"
check "  aucune donnée interne exposée au public" true "$(js 'return Object.keys(j).join() === "slug,titre,intro,sections,updatedAt"')"

echo "── Un brouillon publié est figé"
check "republication → 409" 409 $(req POST "/admin/brouillons/$B1/publier" "$TADM")
check "modification → 409" 409 $(req PATCH "/admin/brouillons/$B1" "$TADM" "{\"payload\":$(page "TEST-ADM tard")}")
check "suppression → 409" 409 $(req DELETE "/admin/brouillons/$B1" "$TADM")
check "nouveau brouillon sur le même slug sans cible → 409" 409 $(req POST /admin/brouillons "$TADM" "{\"type\":\"PAGE_SITE\",\"payload\":$(page "TEST-ADM doublon")}")

echo "── Seconde version, puis restauration depuis l'historique"
check "brouillon d'édition visant la page publiée" 201 $(req POST /admin/brouillons "$TADM" "{\"type\":\"PAGE_SITE\",\"cibleId\":\"$PAGE_ID\",\"payload\":$(page "$TITRE_V3")}")
B2=$(jget j.id)
check "publication de la version 3" 201 $(req POST "/admin/brouillons/$B2/publier" "$TADM")
check "  le site public affiche la version 3" "$TITRE_V3" "$(req GET "/contenu-site/$SLUG" "" >/dev/null; jget j.titre)"
H_ENTREE=$($PSQL -tA -c "select id from historique_admin where cible_id='$PAGE_ID' and action='PUBLIE' and avant is not null order by created_at desc limit 1;" | head -1)
check "l'édition a journalisé l'état antérieur" t "$($PSQL -tA -c "select (avant is not null) from historique_admin where id='$H_ENTREE';")"
check "restaurer prépare un nouveau brouillon" 201 $(req POST "/admin/historique/$H_ENTREE/restaurer" "$TADM")
B3=$(jget j.id)
check "  état BROUILLON" BROUILLON "$(jget j.etat)"
check "  le site public n'a pas bougé" "$TITRE_V3" "$(req GET "/contenu-site/$SLUG" "" >/dev/null; jget j.titre)"
check "historique filtré sur la page" 200 $(req GET "/admin/historique?type=PAGE_SITE&cibleId=$PAGE_ID" "$TADM")
check "  au moins trois entrées (création, publications)" true "$([ "$($PSQL -tA -c "select count(*) from historique_admin where cible_id='$PAGE_ID';" | tr -dc '0-9')" -ge 3 ] && echo true)"
check "le résumé suit la publication" true "$(req GET /admin/resume "$TADM" >/dev/null; js 'return j.pagesPubliees >= 1 && j.brouillons >= 1')"

echo "── Identifiants inconnus et uploads"
check "brouillon inconnu en modification → 404" 404 $(req PATCH "/admin/brouillons/00000000-0000-4000-8000-000000000000" "$TADM" "{\"payload\":$(page "TEST-ADM hors cible")}")
check "entrée d'historique inconnue → 404" 404 $(req POST "/admin/historique/00000000-0000-4000-8000-000000000000/restaurer" "$TADM")
check "publication d'un brouillon inconnu → 404" 404 $(req POST "/admin/brouillons/00000000-0000-4000-8000-000000000000/publier" "$TADM")
check "téléversement sans fichier → 400" 400 "$(curl -s -o "$BODY" -w '%{http_code}' -X POST "$A/admin/media" -H "Authorization: Bearer $TADM")"
check "fichier qui n'est pas une image → 415" 415 "$(curl -s -o "$BODY" -w '%{http_code}' -X POST "$A/admin/media" -H "Authorization: Bearer $TADM" -F "file=@$FICHIER")"
check "  le message nomme les formats acceptés" JPEG "$(js 'return /JPEG/.test(j.message) ? "JPEG" : ""')"
check "téléversement refusé à un élève → 403" 403 "$(curl -s -o "$BODY" -w '%{http_code}' -X POST "$A/admin/media" -H "Authorization: Bearer $TA" -F "file=@$FICHIER")"
check "suppression du brouillon non publié" 200 $(req DELETE "/admin/brouillons/$B3" "$TADM")

nettoyer
bilan
