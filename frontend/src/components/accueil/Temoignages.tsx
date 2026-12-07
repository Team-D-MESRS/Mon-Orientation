'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { TEMOIGNAGES, TEMOIGNAGES_ILLUSTRATIFS } from '@/lib/temoignages';

const N = TEMOIGNAGES.length;
const DELAI_MS = 6500;
/** Fenêtre affichée de part et d'autre de la carte active ; la position 3 est repliée (largeur 0) pour que
 *  les cartes qui entrent ou sortent le fassent sans saut de mise en page. */
const PORTEE = 3;
const modulo = (n: number) => ((n % N) + N) % N;

/**
 * Carrousel « coverflow » : la carte active s'ouvre en grand (résultat, citation, photo), ses voisines
 * restent des vignettes photo qui rapetissent avec la distance. Défilement automatique avec bouton pause
 * (WCAG 2.2.2), mis en pause au survol et au focus, désactivé si l'utilisateur réduit les animations.
 */
export function Temoignages() {
  // `actif` = carte affichée ; `cible` = carte demandée. Pour un saut de plusieurs cartes, on avance une
  // carte à la fois jusqu'à la cible : chaque pas ne fait entrer ou sortir que des cartes repliées
  // (largeur 0), donc aucun saut de mise en page, et l'enchaînement reste fluide.
  const [actif, setActif] = useState(0);
  const [cible, setCible] = useState(0);
  const [pauseUtilisateur, setPauseUtilisateur] = useState(false);
  const [survol, setSurvol] = useState(false);
  const [mouvementReduit, setMouvementReduit] = useState(false);
  const debutTouche = useRef<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const maj = () => setMouvementReduit(mq.matches);
    maj();
    mq.addEventListener('change', maj);
    return () => mq.removeEventListener('change', maj);
  }, []);

  const enLecture = !pauseUtilisateur && !survol && !mouvementReduit;

  useEffect(() => {
    if (!enLecture || actif !== cible) return;
    const t = window.setTimeout(() => setCible((c) => modulo(c + 1)), DELAI_MS);
    return () => window.clearTimeout(t);
  }, [enLecture, actif, cible]);

  useEffect(() => {
    if (actif === cible) return;
    const avant = modulo(cible - actif);
    const pas = avant <= N / 2 ? 1 : -1;
    const t = window.setTimeout(() => setActif((a) => modulo(a + pas)), mouvementReduit ? 0 : 150);
    return () => window.clearTimeout(t);
  }, [actif, cible, mouvementReduit]);

  const aller = useCallback((i: number) => setCible(modulo(i)), []);

  const fenetre = [];
  for (let d = -PORTEE; d <= PORTEE; d++) fenetre.push({ d, t: TEMOIGNAGES[modulo(actif + d)] });

  return (
    <div
      className="mo-tm"
      role="region"
      aria-roledescription="carrousel"
      aria-label="Avis d’élèves et de parents"
      onMouseEnter={() => setSurvol(true)}
      onMouseLeave={() => setSurvol(false)}
      onFocusCapture={() => setSurvol(true)}
      onBlurCapture={() => setSurvol(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') aller(cible + 1);
        if (e.key === 'ArrowLeft') aller(cible - 1);
      }}
    >
      <ul
        className="mo-tm-piste"
        aria-live={enLecture ? 'off' : 'polite'}
        onTouchStart={(e) => { debutTouche.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          if (debutTouche.current === null) return;
          const dx = e.changedTouches[0].clientX - debutTouche.current;
          if (Math.abs(dx) > 40) aller(cible + (dx < 0 ? 1 : -1));
          debutTouche.current = null;
        }}
      >
        {fenetre.map(({ d, t }) => {
          const estActif = d === 0;
          return (
            <li
              key={t.id}
              className="mo-tm-slide"
              data-pos={Math.abs(d)}
              role="group"
              aria-roledescription="avis"
              aria-label={`${modulo(actif + d) + 1} sur ${N}`}
              aria-hidden={estActif ? undefined : true}
            >
              {!estActif && Math.abs(d) < PORTEE && (
                <button type="button" tabIndex={-1} className="mo-tm-choisir" aria-label={`Voir l’avis de ${t.prenom}`} onClick={() => aller(actif + d)} />
              )}
              <figure className="mo-tm-carte" style={{ margin: 0 }}>
                <div className="mo-tm-texte">
                  <div className="mo-tm-texte-inner">
                    <p className="mo-tm-chiffre">{t.resultat}</p>
                    <blockquote className="mo-tm-citation">{t.citation}</blockquote>
                    <figcaption className="mo-tm-tags">
                      <span>{t.prenom}</span>
                      <span>{t.profil}</span>
                    </figcaption>
                  </div>
                </div>
                <div className="mo-tm-photo">
                  <img src={t.photo} alt="" style={{ objectPosition: t.cadrage }} loading={Math.abs(d) <= 1 ? 'eager' : 'lazy'} />
                  <span className="mo-tm-marque" aria-hidden="true">{t.marque}</span>
                </div>
              </figure>
            </li>
          );
        })}
      </ul>

      <div className="mo-tm-controles">
        <button type="button" className="mo-tm-fleche" onClick={() => aller(cible - 1)} aria-label="Avis précédent">
          <ChevronLeft size={17} aria-hidden="true" />
        </button>
        <ul className="mo-tm-points">
          {TEMOIGNAGES.map((t, i) => (
            <li key={t.id}>
              <button type="button" aria-current={i === cible ? 'true' : undefined} aria-label={`Avis ${i + 1} : ${t.prenom}`} onClick={() => aller(i)} />
            </li>
          ))}
        </ul>
        <button type="button" className="mo-tm-fleche" onClick={() => aller(cible + 1)} aria-label="Avis suivant">
          <ChevronRight size={17} aria-hidden="true" />
        </button>
        {!mouvementReduit && (
          <button
            type="button"
            className="mo-tm-fleche"
            onClick={() => setPauseUtilisateur((p) => !p)}
            aria-label={pauseUtilisateur ? 'Reprendre le défilement' : 'Mettre le défilement en pause'}
            aria-pressed={pauseUtilisateur}
          >
            {pauseUtilisateur ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
          </button>
        )}
      </div>

      {/* Les prénoms et citations du fichier de données sont écrits pour la maquette. Tant que le drapeau
          n'est pas redescendu (témoignages réels + consentement recueillis), la page le dit : sur un site
          d'État, un avis inventé présenté comme vrai ne se rattrape pas après coup. */}
      {TEMOIGNAGES_ILLUSTRATIFS && (
        <p className="mo-tm-illustration">Avis d’illustration — aucun témoignage réel n’a encore été recueilli.</p>
      )}
    </div>
  );
}
