'use client';

import { DEPARTEMENTS_BENIN, LARGEUR_CARTE_BENIN, HAUTEUR_CARTE_BENIN } from '@/lib/departements-benin';

/**
 * Carte des 12 départements du Bénin (tracés réels, voir departements-benin.ts), dans l'esprit du
 * sélecteur de région de benin.bj : contour neutre par défaut, teinte de marque sur les départements où
 * la filière est offerte, remplissage plein + ombre sur celui sélectionné. Un département sans offre
 * reste cliquable nulle part — juste là pour le contexte géographique du pays entier.
 *
 * Le pays est deux fois plus haut que large : tracé seul, il ne remplissait que 28 % de la largeur du
 * cadre (186 px sur 654 mesurés à 1280 px) et réduisait les plus petits départements à des cibles de
 * quelques pixels — 13 × 7 px pour le Littoral. La colonne de droite occupe cette place vide avec ce que
 * la carte ne peut pas dire : la légende des trois états, le compte par département cliquable (77 × 26 px
 * mesurés), et le moyen de retirer une sélection sans retrouver le tracé du doigt.
 */
export function CarteLieuxFormation({
  nbParDepartement,
  departementActif,
  onSelectionner,
}: {
  nbParDepartement: Map<string, number>;
  departementActif: string | null;
  onSelectionner: (departement: string) => void;
}) {
  const offertes = DEPARTEMENTS_BENIN.map((dep) => ({ nom: dep.nom, nb: nbParDepartement.get(dep.nom) ?? 0 })).filter(
    (dep) => dep.nb > 0,
  );
  const total = offertes.reduce((n, dep) => n + dep.nb, 0);

  return (
    <div className="rounded-bj-lg border border-bj-gray-925 shadow-card bg-surface p-4v flex flex-col sm:flex-row items-center gap-4v">
      <svg
        viewBox={`0 0 ${LARGEUR_CARTE_BENIN} ${HAUTEUR_CARTE_BENIN}`}
        style={{ height: 'clamp(380px, 46vw, 460px)', width: 'auto', maxWidth: '100%' }}
        role="group"
        aria-label="Carte du Bénin par département"
      >
        {DEPARTEMENTS_BENIN.map((dep) => {
          const nb = nbParDepartement.get(dep.nom) ?? 0;
          const actif = departementActif === dep.nom;
          if (nb === 0) {
            return <path key={dep.nom} d={dep.d} fill="none" stroke="var(--color-text-secondary)" strokeOpacity={0.25} strokeWidth={1} />;
          }
          return (
            <path
              key={dep.nom}
              d={dep.d}
              role="button"
              tabIndex={0}
              aria-label={`Voir les établissements du département de ${dep.nom} (${nb})`}
              aria-pressed={actif}
              onClick={() => onSelectionner(dep.nom)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectionner(dep.nom);
                }
              }}
              fill={actif ? 'var(--color-primary)' : 'var(--color-primary-soft)'}
              stroke={actif ? 'var(--color-primary-strong)' : 'var(--color-primary)'}
              strokeWidth={actif ? 1.5 : 1}
              className="cursor-pointer outline-none transition-colors duration-150 hover:fill-[var(--color-primary)] focus-visible:fill-[var(--color-primary)]"
              style={actif ? { filter: 'drop-shadow(0 2px 4px rgba(11, 143, 103, 0.45))' } : undefined}
            >
              <title>
                {dep.nom} — {nb === 1 ? 'un établissement' : `${nb} établissements`}
              </title>
            </path>
          );
        })}
      </svg>

      <div className="flex-1 min-w-0 w-full">
        <p className="text-sm font-medium mb-3v">
          {total === 1 ? 'Un établissement' : `${total} établissements`} dans{' '}
          {offertes.length === 1 ? 'un département' : `${offertes.length} départements`}
        </p>
        <ul className="flex flex-wrap gap-2v" aria-label="Départements où la filière est offerte">
          {offertes.map((dep) => {
            const actif = departementActif === dep.nom;
            return (
              <li key={dep.nom}>
                <button
                  type="button"
                  onClick={() => onSelectionner(dep.nom)}
                  aria-pressed={actif}
                  className={`rounded-full border px-2v py-1v text-xs font-medium transition-colors ${
                    actif ? 'border-primary-strong bg-primary text-text-on-primary' : 'border-primary-strong bg-primary-soft text-primary-strong hover:bg-primary hover:text-text-on-primary'
                  }`}
                >
                  {dep.nom} <span className="font-normal opacity-80">({dep.nb})</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-3v text-xs text-text-secondary">
          Les départements non listés n&apos;ont pas d&apos;offre publiée pour cette filière.
        </p>
        {departementActif && (
          <button type="button" onClick={() => onSelectionner(departementActif)} className="mt-2v text-xs text-primary hover:underline">
            Retirer la sélection
          </button>
        )}
      </div>
    </div>
  );
}
