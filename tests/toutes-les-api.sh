#!/bin/bash
# Enchaîne les cinq suites d'API et rend un seul verdict. Chaque suite reste exécutable seule.
# Prérequis : API locale sur :8080 (./start.sh) et conteneur PostgreSQL « mo-postgres » — voir tests/README.md.
#
# Une pause sépare les suites : l'identification est limitée à 5 tentatives par minute et par compte, et
# quatre des suites se connectent avec DEMO-3E-0001. Enchaînées sans attendre, la dernière tombe sur un 429
# qui n'a rien à voir avec le code testé. PAUSE=0 pour les lancer d'affilée quand on a corrigé une suite
# qui ne touche pas ces comptes.
cd "$(dirname "$0")/.." || exit 1
PAUSE=${PAUSE:-60}
SUITES=(securite parcours-eleve catalogue admin conseiller)

total_ok=0
total_ko=0
defaillantes=()

for index in "${!SUITES[@]}"; do
  nom=${SUITES[$index]}
  echo ""
  echo "════════════════ tests/api/$nom.sh ════════════════"
  sortie=$(bash "tests/api/$nom.sh" 2>&1)
  printf '%s\n' "$sortie"

  ok=$(printf '%s\n' "$sortie" | sed -n 's/^RÉSULTAT : \([0-9]*\) OK.*/\1/p')
  ko=$(printf '%s\n' "$sortie" | sed -n 's/.*\/ \([0-9]*\) échec(s).*/\1/p')
  if [ -z "$ok" ] || [ -z "$ko" ]; then
    echo "✘ $nom.sh n'a pas rendu de bilan (suite interrompue ?)"
    defaillantes+=("$nom")
    total_ko=$((total_ko + 1))
  else
    total_ok=$((total_ok + ok))
    total_ko=$((total_ko + ko))
    [ "$ko" -gt 0 ] && defaillantes+=("$nom")
  fi

  if [ "$index" -lt $((${#SUITES[@]} - 1)) ] && [ "$PAUSE" -gt 0 ]; then
    sleep "$PAUSE"
  fi
done

echo ""
echo "════════════════ BILAN COMPLET ════════════════"
echo "$total_ok OK / $total_ko échec(s) — suites : ${SUITES[*]}"
if [ "${#defaillantes[@]}" -gt 0 ]; then
  echo "En échec : ${defaillantes[*]}"
  exit 1
fi
exit 0
