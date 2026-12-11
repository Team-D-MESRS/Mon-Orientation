'use client';

import { DEPARTEMENTS_BENIN, LARGEUR_CARTE_BENIN, HAUTEUR_CARTE_BENIN } from '@/lib/departements-benin';

/**
 * Carte des 12 départements du Bénin (tracés réels, voir departements-benin.ts), dans l'esprit du
 * sélecteur de région de benin.bj : contour neutre par défaut, teinte de marque sur les départements où
 * la filière est offerte, remplissage plein + ombre sur celui sélectionné. Un département sans offre
 * reste cliquable nulle part — juste là pour le contexte géographique du pays entier.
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
  return (
    <div className="rounded-bj-lg border border-bj-gray-925 shadow-card bg-surface p-4v flex justify-center">
      <svg
        viewBox={`0 0 ${LARGEUR_CARTE_BENIN} ${HAUTEUR_CARTE_BENIN}`}
        style={{ height: '380px', width: 'auto', maxWidth: '100%' }}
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
    </div>
  );
}
