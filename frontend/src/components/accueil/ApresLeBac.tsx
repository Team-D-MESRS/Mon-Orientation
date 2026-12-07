'use client';

import Link from 'next/link';
import { ArrowRight, Backpack, GraduationCap, School } from 'lucide-react';
import { Apparition } from '@/components/animation/Apparition';
import { useCatalogueAccueil } from './useCatalogueAccueil';

/** Raccourci « Après le BEPC ou après le bac ? » : deux parcours côte à côte, une pastille par série du bac. */
export function ApresLeBac() {
  const { donnees, erreur } = useCatalogueAccueil();

  return (
    <div className="mo-bac-panel">
      <div className="mo-bac-entete">
        <span className="mo-bac-medaillon" aria-hidden="true"><GraduationCap size={44} strokeWidth={1.6} /></span>
        <div>
          <h2>Après le BEPC ou après le bac&nbsp;?</h2>
          <p>Choisis ton étape : on t’emmène directement vers les formations qui te sont ouvertes.</p>
        </div>
      </div>

      <div className="mo-bac-parcours">
        <div className="mo-bac-voie">
          <span className="mo-bac-voie-icone" aria-hidden="true"><Backpack size={30} strokeWidth={1.7} /></span>
          <p className="mo-bac-question">Tu es en 4e ou en 3e&nbsp;?</p>
          <p className="mo-bac-help">Lycées généraux, techniques, agricoles et formations professionnelles.</p>
          <Link href="/catalogue?niveau=APRES_BEPC" className="mo-bac-cta">Formations après le BEPC <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>

        <span className="mo-bac-ou" aria-hidden="true">ou</span>

        <div className="mo-bac-voie">
          <span className="mo-bac-voie-icone" aria-hidden="true"><School size={30} strokeWidth={1.7} /></span>
          <p className="mo-bac-question">Tu es en 1re, en Terminale ou déjà bachelier&nbsp;?</p>
          <p className="mo-bac-help">Choisis ta série : tu verras les formations du supérieur qui l’acceptent.</p>
          {erreur ? (
            <Link href="/catalogue?niveau=APRES_BAC" className="mo-bac-cta">Formations après le bac <ArrowRight size={16} aria-hidden="true" /></Link>
          ) : (
            <ul className="mo-series-grid" aria-busy={!donnees}>
              {donnees
                ? donnees.series.map((s, i) => (
                    <Apparition as="li" key={s.serie} effet="zoom" delai={200 + i * 35}>
                      <Link href={`/catalogue?serie=${encodeURIComponent(s.serie)}&niveau=APRES_BAC`} aria-label={`Bac ${s.serie} — ${s.libelle}`} title={`Bac ${s.serie} — ${s.libelle}`}>
                        {s.serie}
                      </Link>
                    </Apparition>
                  ))
                : Array.from({ length: 10 }).map((_, i) => <li key={i} className="mo-series-skeleton" />)}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
