// Page d'accueil : contenus exacts, recherche, raccourcis vers le catalogue filtré, boutons selon la connexion, mobile.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lancerNavigateur, rapporteur } from './cdp.mjs';

const BASE = process.env.FRONT_URL ?? 'http://localhost:3000';
const API = process.env.API_URL ?? 'http://localhost:8080/api';
const OUT = process.argv[2] ?? fileURLToPath(new URL('./captures', import.meta.url));
mkdirSync(OUT, { recursive: true });

const nav = await lancerNavigateur();
const r = rapporteur();
const dansMain = (t) => `document.querySelector('main').textContent.includes(${JSON.stringify(t)})`;
const series = "document.querySelectorAll('main a[href*=\"serie=\"]')";
const domaines = "document.querySelectorAll('main a[href^=\"/catalogue?domaine=\"]')";

// Élèves et parents : identification EducMaster. Personnels du ministère : accès dédié.
async function connecter(identifiant, cible, chemin = '/identification') {
  await nav.aller(`${BASE}${chemin}`);
  await nav.attendre("!!document.querySelector('#identifiant')");
  await nav.saisir('#identifiant', identifiant);
  await nav.saisir('#password', 'Demo2026!');
  await nav.cliquer('button[type=submit]');
  await nav.attendre(`location.pathname === ${JSON.stringify(cible)}`);
}
async function deconnecter() {
  await nav.cliquerTexte('Déconnexion', 'header button');
  await nav.attendre("location.pathname === '/' && !localStorage.getItem('refreshToken')");
}
const accueil = async () => {
  await nav.aller(`${BASE}/`);
  await nav.attendre(`${series}.length === 14 && ${domaines}.length === 16`);
};
// Fait défiler toute la page par paliers (déclenche les apparitions), puis revient en haut.
// behavior: 'instant' : html a scroll-behavior: smooth, chaque scrollTo annule le précédent et la
// page plafonnait à 3 544 px sur 7 021 — les dernières sections restaient masquées.
// Sous 767 px, les grilles deviennent des rangées à défilement horizontal : une tuile sortie sur la
// droite n'intersecte pas le viewport et attend le balayage du doigt, qu'on simule ici.
const defiler = () =>
  nav.evaluer(`(async () => {
    for (let y = 0; y <= document.documentElement.scrollHeight; y += innerHeight / 2) {
      scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 120));
    }
    for (const rangee of document.querySelectorAll('main *')) {
      const deborde = rangee.scrollWidth - rangee.clientWidth > 8 && ['auto', 'scroll'].includes(getComputedStyle(rangee).overflowX);
      if (!deborde) continue;
      rangee.scrollIntoView({ block: 'center', behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 120));
      for (let x = 0; x <= rangee.scrollWidth; x += rangee.clientWidth / 2) {
        rangee.scrollLeft = x;
        await new Promise((r) => setTimeout(r, 80));
      }
      rangee.scrollLeft = 0;
    }
    scrollTo({ top: 0, behavior: 'instant' });
    return true;
  })()`);
const tousApparus = "document.querySelectorAll('[data-apparition]:not([data-apparu])').length === 0";
// data-apparu est posé au début de l'animation : attendre la fin des transitions (délai le plus long + durée) avant une capture
const finAnimations = () => nav.evaluer('new Promise((r) => setTimeout(() => r(true), 2000))');
const opaciteDomaine =
  "getComputedStyle(document.querySelector('main a[href=\"/catalogue?domaine=NUMERIQUE\"]').closest('[data-apparition]')).opacity";

try {
  await nav.taille(1280, 900);
  await accueil();
  r.verifier(
    'Contenus exacts : ni « 100 filières », ni langues non disponibles, ni lien Statistiques',
    await nav.evaluer(`!${dansMain('100 filières')} && !${dansMain('Bariba')} && !${dansMain('Yoruba')} && !document.querySelector('main a[href="/stats"]')`),
  );
  // Phrase fixe, lue par les lecteurs d'écran : le compteur visible part de 0 et ne défile qu'au scroll
  const phraseFixe =
    "([...document.querySelectorAll('main p')].find((e) => e.textContent.includes('formations recensées'))?.querySelector('.sr-only')?.textContent ?? '')";
  r.verifier(
    'Chiffres lus dans le catalogue',
    await nav.evaluer(`/^[1-9]\\d* formations recensées dans 16 domaines/.test(${phraseFixe})`),
    await nav.evaluer(phraseFixe),
  );
  r.verifier("Visiteur : « S'identifier », sans création de compte", await nav.evaluer(`${dansMain("S'identifier")} && !document.querySelector('main a[href="/inscription"]')`));
  r.verifier('Exemple de Guido présenté en français', await nav.evaluer(`${dansMain('Exemple de question écrite en français')}`));

  // Animations au défilement
  r.verifier(
    'Animations actives ; hors de l’écran, les tuiles de domaine attendent le défilement',
    await nav.evaluer(`document.documentElement.hasAttribute('data-animations') && ${opaciteDomaine} === '0'`),
  );
  await defiler();
  await nav.attendre(tousApparus, 10000);
  await nav.attendre(`${opaciteDomaine} === '1'`, 5000);
  await finAnimations();
  r.verifier(
    'Au défilement, tous les blocs apparaissent et le compteur atteint le total',
    await nav.evaluer(
      "(() => { const p = [...document.querySelectorAll('main p')].find((e) => e.textContent.includes('formations recensées')); return p.querySelector('[aria-hidden] .tabular-nums').textContent === p.querySelector('.sr-only').textContent.split(' ')[0]; })()",
    ),
  );
  await nav.capture(`${OUT}/a1-accueil.png`);

  // Préférence système « réduire les animations » : rien n'est masqué ni animé
  await nav.media('', [{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await accueil();
  r.verifier(
    'Animations réduites : tout est visible d’emblée',
    await nav.evaluer(`!document.documentElement.hasAttribute('data-animations') && ${opaciteDomaine} === '1'`),
  );
  await nav.media('');

  await nav.saisir('#recherche-accueil', 'medecine');
  await nav.cliquer('form[role=search] button[type=submit]');
  await nav.attendre(`location.pathname === '/catalogue' && location.search.includes('q=medecine') && document.body.textContent.includes('Médecine générale')`);
  r.verifier('Recherche de l’accueil → catalogue filtré', true);

  await accueil();
  await nav.cliquer('main a[aria-label^="Bac D "]');
  await nav.attendre(`location.pathname === '/catalogue' && location.search.includes('serie=D') && document.body.textContent.includes('accessibles avec un bac D')`);
  r.verifier('Pastille « D » → formations accessibles avec un bac D', true);

  await accueil();
  await nav.cliquer('main a[href="/catalogue?domaine=NUMERIQUE"]');
  const nbNumerique = (await (await fetch(`${API}/filiere?domaine=NUMERIQUE&limit=1`)).json()).total;
  await nav.attendre(`location.search.includes('domaine=NUMERIQUE') && document.body.textContent.includes('${nbNumerique} filière${nbNumerique > 1 ? 's' : ''} trouvée${nbNumerique > 1 ? 's' : ''}')`);
  r.verifier(`Tuile Numérique → ${nbNumerique} formations`, true);

  await connecter('DEMO-TLE-0001', '/espace-apprenant');
  await accueil();
  await nav.attendre(`!!document.querySelector('main a[href="/espace-apprenant"]') && ${dansMain('Bonjour Koffi')}`);
  r.verifier("Élève connecté : « Mon espace » à la place de « S'identifier »", await nav.evaluer(`!${dansMain("S'identifier")}`));
  await deconnecter();

  await connecter('dges.demo@monorientation.bj', '/stats', '/personnels');
  await accueil();
  await nav.attendre(`!!document.querySelector('main a[href="/stats"]') && ${dansMain('Tableau de bord')}`);
  r.verifier('DGES connecté : « Tableau de bord »', true);
  await deconnecter();

  await nav.taille(390, 844, true);
  await accueil();
  r.verifier('Mobile : pas de débordement horizontal', await nav.evaluer('innerWidth === 390 && document.documentElement.scrollWidth <= 390'));
  await defiler();
  await nav.attendre(tousApparus, 10000);
  await finAnimations();
  await nav.capture(`${OUT}/a2-accueil-mobile.png`);
  r.verifier('Aucune erreur d’hydratation', !nav.erreursConsole.some((e) => /hydrat|did not match/i.test(e)));
} catch (e) {
  r.verifier('Scénario interrompu', false, e.message);
  await nav.capture(`${OUT}/a-echec.png`).catch(() => {});
} finally {
  if (nav.erreursConsole.length) console.log('Erreurs console :', nav.erreursConsole.slice(0, 6));
  console.log(`RÉSULTAT : ${r.bilan}`);
  await nav.fermer();
  process.exit(r.succes ? 0 : 1);
}
