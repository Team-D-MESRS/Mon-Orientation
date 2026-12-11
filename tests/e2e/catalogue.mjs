import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lancerNavigateur, rapporteur } from './cdp.mjs';

const BASE = process.env.FRONT_URL ?? 'http://localhost:3000';
const API = process.env.API_URL ?? 'http://localhost:8080/api';
const OUT = process.argv[2] ?? fileURLToPath(new URL('./captures', import.meta.url));
mkdirSync(OUT, { recursive: true });

const sql = (requete) =>
  execSync(`docker exec -i ${process.env.PG_CONTAINER ?? 'mo-postgres'} psql -U mo_user -d mon_orientation -q`, { input: requete });
const reinitialiser = () =>
  sql("delete from favoris where apprenant_nip like 'DEMO-%'; delete from preferences where apprenant_nip = 'DEMO-TLE-0001';");
// Les fiches masquées (séries générales du bac) sortent des listes : leur id vient des filtres du catalogue
const idDe = async (code) => {
  if (/^BAC-(A[12]|B|C|D)$/.test(code)) {
    const { series } = await (await fetch(`${API}/filiere/filtres`)).json();
    return series.find((s) => `BAC-${s.serie}` === code).filiereId;
  }
  return (await (await fetch(`${API}/filiere?search=${code}`)).json()).items.find((f) => f.code === code).id;
};
const totalDe = async (parametres) => (await (await fetch(`${API}/filiere?limit=1&${parametres}`)).json()).total;

const nav = await lancerNavigateur();
const r = rapporteur();
const contient = (t) => `document.body.textContent.includes(${JSON.stringify(t)})`;
const trouvees = (n) => `${n} filière${n > 1 ? 's' : ''} trouvée${n > 1 ? 's' : ''}`;
const nbCartes = "document.querySelectorAll('main article').length";
const barre = "document.querySelector('[aria-label=\"Comparateur de formations\"]')";
// Le compteur du tableau de bord n'est plus une liste <li> mais une tuile StatCard dont le lien résume
// la métrique dans son nom accessible : « Formations sauvegardées : 3 ».
const favorisDuTableauDeBord =
  "[...document.querySelectorAll('a[aria-label]')].find((a) => a.getAttribute('aria-label').startsWith('Formations sauvegardées : '))?.getAttribute('aria-label').split(': ')[1]";
// En émulation mobile, un contenu trop large élargit la fenêtre (innerWidth > 390) : on compare à la largeur de l'écran
const sansDebordement = (largeur) => `innerWidth === ${largeur} && document.documentElement.scrollWidth <= ${largeur}`;
const js = JSON.stringify;

/** Clique le bouton (texte ou nom accessible) de la carte dont le texte contient `carte`. */
const nomAccessible = (bouton) => `((b.getAttribute('aria-label') ?? '') + ' ' + (b.getAttribute('title') ?? '') + ' ' + b.textContent)`;
const cliquerDansCarte = (carte, bouton) =>
  nav.evaluer(`(() => {
    const c = [...document.querySelectorAll('main article')].find((a) => a.textContent.includes(${js(carte)}));
    if (!c) throw new Error('carte introuvable : ' + ${js(carte)});
    const b = [...c.querySelectorAll('button')].find((b) => ${nomAccessible('b')}.includes(${js(bouton)}));
    if (!b) throw new Error('bouton introuvable : ' + ${js(bouton)});
    b.click();
    return true;
  })()`);
// « Comparer » est un bouton à libellé visible avec aria-pressed ; le cœur des fiches du catalogue est
// une IconButton sans texte, dont l'état se lit dans l'aria-label (« Mettre … » / « Retirer … »).
const etatDansCarte = (carte, bouton) =>
  `(() => { const fiche = [...document.querySelectorAll('main article')].find((a) => a.textContent.includes(${js(carte)})); const b = [...(fiche?.querySelectorAll('button[aria-pressed]') ?? [])].find((e) => e.textContent.toLowerCase().includes(${js(bouton)}.toLowerCase())); return b?.getAttribute('aria-pressed'); })()`;
const boutonFavori = (carte) =>
  `(() => { const fiche = [...document.querySelectorAll('main article')].find((a) => a.textContent.includes(${js(carte)})); return [...(fiche?.querySelectorAll('button') ?? [])].find((b) => ${nomAccessible('b')}.includes('favoris')); })()`;
const etatFavori = (carte) =>
  `(() => { const b = ${boutonFavori(carte)}; if (!b) return null; return b.getAttribute('aria-pressed') !== null ? b.getAttribute('aria-pressed') === 'true' : (b.getAttribute('aria-label') ?? '').startsWith('Retirer'); })()`;
// Le nom accessible du cœur cite la formation entre « Mettre » et « en favoris » : le libellé n'est
// jamais contigu, cliquer par texte le manquerait. Le cœur reste désactivé tant que le magasin de
// favoris n'a pas récupéré la liste du compte — on attend ce chargement avant de cliquer.
const cliquerFavori = async (carte) => {
  await nav.attendre(`${boutonFavori(carte)} && !${boutonFavori(carte)}.disabled`);
  await nav.evaluer(`(() => { const b = ${boutonFavori(carte)}; if (!b) throw new Error('cœur introuvable : ' + ${js(carte)}); b.click(); return true; })()`);
};

async function connecter(identifiant) {
  await nav.aller(`${BASE}/identification`);
  await nav.attendre("!!document.querySelector('#identifiant')");
  await nav.saisir('#identifiant', identifiant);
  await nav.saisir('#password', 'Demo2026!');
  await nav.cliquer('button[type=submit]');
  await nav.attendre("location.pathname === '/espace-apprenant'");
}
async function deconnecter() {
  await nav.cliquerTexte('Déconnexion', 'header button');
  await nav.attendre("location.pathname === '/' && !localStorage.getItem('refreshToken')");
}

try {
  reinitialiser();
  await nav.taille(1280, 900);
  const TOTAL = await totalDe('');
  const NB_NUMERIQUE = await totalDe('domaine=NUMERIQUE');
  const NB_BOURSES = await totalDe('bourses=true');

  // ── Visiteur : recherche et filtres
  await nav.aller(`${BASE}/catalogue`);
  await nav.attendre(`${nbCartes} > 0 && ${contient(`${trouvees(TOTAL)}`)}`);
  r.verifier(
    `Visiteur : ${TOTAL} fiches, pas de cœur (réservé aux élèves)`,
    await nav.evaluer("[...document.querySelectorAll('main article button')].every((b) => b.textContent.includes('Comparer'))"),
  );

  await nav.saisir('#recherche', 'electricite');
  await nav.attendre(`location.search.includes('q=electricite') && ${contient("Métiers de l'électricité")} && !${contient(`${TOTAL} filière(s)`)}`);
  r.verifier('Recherche sans accent : « electricite » trouve le DTM Électricité', true, await nav.evaluer(`${nbCartes} + ' fiche(s)'`));

  await nav.cliquerTexte('Tout effacer', 'button');
  await nav.attendre(`${contient(`${trouvees(TOTAL)}`)} && document.querySelector('#recherche').value === ''`);
  await nav.saisir('#filtre-domaine', 'NUMERIQUE');
  await nav.attendre(`location.search.includes('domaine=NUMERIQUE') && ${contient(`${trouvees(NB_NUMERIQUE)}`)}`);
  r.verifier(`Filtre domaine : Numérique (${NB_NUMERIQUE})`, await nav.evaluer(`${nbCartes} === ${Math.min(NB_NUMERIQUE, 48)}`));
  await nav.cliquerTexte('Tout effacer', 'button');
  await nav.attendre(contient(`${trouvees(TOTAL)}`));
  await nav.cliquerTexte('Avec bourses', 'label');
  await nav.attendre(`location.search.includes('bourses=true') && ${contient(`${trouvees(NB_BOURSES)}`)}`);
  r.verifier(`Filtre bourses (${NB_BOURSES})`, true);
  await nav.cliquerTexte('Tout effacer', 'button');
  await nav.attendre(contient(`${trouvees(TOTAL)}`));
  const NB_BORGOU = await totalDe('departement=Borgou');
  await nav.saisir('#filtre-departement', 'Borgou');
  await nav.attendre(`location.search.includes('departement=Borgou') && ${contient(`${trouvees(NB_BORGOU)}`)}`);
  r.verifier(
    `Filtre département : Borgou (${NB_BORGOU}), parmi les 12 départements`,
    await nav.evaluer("document.querySelectorAll('#filtre-departement option').length === 13"),
  );

  // Pagination : 48 formations à la fois
  await nav.aller(`${BASE}/catalogue?serie=D`);
  await nav.attendre(`${nbCartes} === 48`);
  await nav.cliquerTexte('Afficher plus de formations', 'main button');
  await nav.attendre(`${nbCartes} === 96`);
  r.verifier('« Afficher plus » charge les 48 suivantes', true);

  // Lien partageable : les filtres sont dans l'adresse
  await nav.aller(`${BASE}/catalogue?serie=D&domaine=SANTE`);
  await nav.attendre(`${contient('Formations du supérieur accessibles avec un bac D')} && ${nbCartes} > 0`);
  r.verifier(
    'Lien « ?serie=D&domaine=SANTE » : formations de santé accessibles avec un bac D',
    await nav.evaluer(
      `document.querySelector('#filtre-serie').value === 'D' && document.querySelector('#filtre-domaine').value === 'SANTE' && ${contient('Médecine générale')} && ${contient('Série admise')}`,
    ),
    await nav.evaluer(`${nbCartes} + ' fiches'`),
  );
  await nav.capture(`${OUT}/c1-catalogue-bac-d.png`, false);

  // ── Comparateur
  await cliquerDansCarte('Médecine générale', 'Comparer');
  await cliquerDansCarte('Pharmacie', 'Comparer');
  await nav.attendre(`${barre}?.textContent.includes('2 formations à comparer')`);
  r.verifier('Comparateur : 2 formations choisies, boutons enfoncés', await nav.evaluer(`${etatDansCarte('Médecine générale', 'comparer')} === 'true'`));
  await cliquerDansCarte('Kinésithérapie', 'Comparer');
  await cliquerDansCarte('Nutrition et diététique', 'Comparer');
  await nav.attendre(`${barre}?.textContent.includes('3 formations au maximum')`);
  r.verifier('Comparateur : 4e formation refusée (3 au maximum)', await nav.evaluer(`${barre}.textContent.includes('3 formations à comparer') && ${etatDansCarte('Nutrition et diététique', 'comparer')} === 'false'`));

  await nav.cliquerTexte('Comparer →', `[aria-label="Comparateur de formations"] a`);
  await nav.attendre("location.pathname === '/catalogue/comparer' && document.querySelectorAll('main thead th').length === 4");
  r.verifier(
    'Tableau : 3 colonnes, 14 critères groupés dont les quotas officiels',
    // 14 lignes de critère + 5 inter-titres de groupe = 19 <tr> ; compter les tr seuls confondait
    // les deux et l'attente de 15 ne correspondait plus au tableau groupé par thème.
    await nav.evaluer(`document.querySelectorAll('main tbody tr > th[scope="row"]').length === 14 && document.querySelectorAll('main tbody tr > th[scope="colgroup"]').length === 5 && ${contient('Places avec bourse')} && ${contient('Matières du classement')}`),
  );
  r.verifier(
    'Partage WhatsApp : le message contient le lien de la comparaison',
    await nav.evaluer("new URL(document.querySelector('a[href^=\"https://wa.me/\"]').href).searchParams.get('text').includes(location.href)"),
  );
  await nav.capture(`${OUT}/c2-comparateur.png`);

  // La largeur émulée ne s'applique qu'au chargement suivant
  await nav.taille(390, 844, true);
  await nav.aller(await nav.evaluer('location.href'));
  await nav.attendre("document.querySelectorAll('main thead th').length === 4");
  r.verifier(
    'Comparateur mobile : le tableau défile, pas la page',
    await nav.evaluer(`${sansDebordement(390)} && (() => { const t = document.querySelector('main .overflow-x-auto'); return t.scrollWidth > t.clientWidth; })()`),
    await nav.evaluer("`page ${document.documentElement.scrollWidth}/${innerWidth}`"),
  );
  await nav.capture(`${OUT}/c3-comparateur-mobile.png`, false);
  await nav.taille(1280, 900);

  await nav.cliquerTexte('Retirer', 'main thead button');
  await nav.attendre("document.querySelectorAll('main thead th').length === 3 && location.search.split(',').length === 2");
  r.verifier('Retirer une colonne met à jour le lien', true);
  await nav.aller(`${BASE}/catalogue/comparer`);
  await nav.attendre("location.search.includes('ids=') && document.querySelectorAll('main thead th').length === 3");
  r.verifier('Sans lien : la sélection du catalogue est reprise', true);

  await nav.aller(`${BASE}/catalogue`);
  await nav.attendre(`${barre}?.textContent.includes('2 formations à comparer')`);
  await nav.cliquerTexte('Vider', '[aria-label="Comparateur de formations"] button');
  await nav.attendre(`!${barre}`);
  r.verifier('Vider la sélection masque la barre', true);

  // ── Fiche d'un DTM : où se former, par département, internat, école des métiers
  await nav.aller(`${BASE}/catalogue/${await idDe('DTM-LTP-ELEC-ENERGIE')}`);
  await nav.attendre(contient('9 établissements'));
  r.verifier(
    'Fiche DTM : 9 lieux par département, internat signalé, école des métiers à part',
    await nav.evaluer(
      `${contient('LTP Natitingou')} && ${contient('Atacora')} && ${contient('Internat')} && ${contient('Écoles des métiers (implantation non publiée)')} && !${contient('LTP Kandi')}`,
    ),
  );

  // ── Carte des départements : elle et la liste se pilotent l'une l'autre. Le harnais ne testait que
  // l'absence de débordement (responsive.mjs) : l'allers-retours clic → sélection → retrait, qui est le
  // seul chemin vers les blocs de liste depuis la carte, restait couvert par personne.
  const traces = "document.querySelectorAll('svg[role=group] path[role=button]')";
  const puces = "document.querySelectorAll('main ul[aria-label=\"Départements où la filière est offerte\"] button[aria-pressed]')";
  r.verifier(
    'Fiche DTM : un département cliquable sur la carte = une puce cliquable dans la légende',
    await nav.evaluer(`${traces}.length >= 3 && ${traces}.length === ${puces}.length`),
    await nav.evaluer(`(${traces}).length + ' tracés / ' + (${puces}).length + ' puces'`),
  );
  await nav.evaluer("(() => { const b = [...document.querySelectorAll('main button[aria-pressed]')].find((x) => x.textContent.includes('Littoral')); if (!b) throw new Error('puce Littoral absente'); b.click(); return true; })()");
  await nav.attendre("!!document.querySelector('main [class*=\"bg-primary-soft\"]')");
  r.verifier(
    'Fiche DTM : la puce sélectionne le tracé correspondant et met en évidence son bloc de liste',
    await nav.evaluer(
      "[...document.querySelectorAll('svg[role=group] path[aria-pressed=true]')].some((p) => p.getAttribute('aria-label').includes('Littoral')) && [...document.querySelectorAll('main button[aria-pressed]')].find((x) => x.textContent.includes('Littoral')).getAttribute('aria-pressed') === 'true'",
    ),
  );
  await nav.evaluer("(() => { const b = [...document.querySelectorAll('main button')].find((x) => x.textContent.includes('Retirer la sélection')); if (!b) throw new Error('bouton de retrait absent'); b.click(); return true; })()");
  r.verifier(
    'Fiche DTM : « Retirer la sélection » ne laisse aucun département pressé',
    await nav.evaluer("document.querySelectorAll('main [aria-pressed=true]').length === 0"),
  );

  // ── Fiche d'un bac : « Et après ? », partage, impression
  await nav.aller(`${BASE}/catalogue/${await idDe('BAC-D')}`);
  await nav.attendre("!!document.querySelector('#poursuites a')");
  r.verifier(
    'Fiche bac D : « Et après ce bac ? » groupé par université, avec médecine',
    await nav.evaluer(
      `${contient('Et après ce bac ?')} && [...document.querySelectorAll('#poursuites a')].some((a) => a.textContent.includes('Médecine générale')) && document.querySelectorAll('#poursuites details').length >= 3`,
    ),
    await nav.evaluer("document.querySelectorAll('#poursuites details').length + ' universités'"),
  );
  r.verifier(
    'Fiche : domaine cliquable, partage et impression proposés',
    await nav.evaluer(
      `!!document.querySelector('a[href="/catalogue?domaine=SCIENCES"]') && ${contient('WhatsApp')} && ${contient('Copier le lien')} && ${contient('Imprimer')} && !${contient('Mettre en favoris')}`,
    ),
  );
  await nav.cliquerTexte('Copier le lien', 'button');
  await nav.attendre(`${contient('Lien copié')} || ${contient('Copie impossible')}`);
  r.verifier('Copier le lien : retour affiché', true, (await nav.evaluer(contient('Lien copié'))) ? 'copié' : 'copie refusée par le navigateur');
  await nav.capture(`${OUT}/c4-fiche-bac-d.png`);
  await nav.media('print');
  r.verifier(
    'Impression : en-tête, pied de page et boutons masqués',
    await nav.evaluer(
      "getComputedStyle(document.querySelector('header')).display === 'none' && getComputedStyle(document.querySelector('footer')).display === 'none' && getComputedStyle(document.querySelector('[aria-label=\"Partager\"]').parentElement).display === 'none'",
    ),
  );
  await nav.capture(`${OUT}/c5-fiche-impression.png`);
  await nav.media('');

  // Fiche du supérieur : admission d'après le guide officiel du MESRS
  await nav.aller(`${BASE}/catalogue/${await idDe('UNIV-EPAC-GC')}`);
  await nav.attendre(`${contient('Admission')} && ${contient('Places avec bourse')}`);
  r.verifier(
    'Fiche Génie civil (EPAC) : mode d’entrée, séries, matières et quotas officiels',
    await nav.evaluer(`${contient('Classement')} && ${contient('Matières du classement')} && ${contient('apresmonbac.bj')} && ${contient('Source officielle')}`),
  );
  await nav.capture(`${OUT}/c9-fiche-superieur.png`);

  // ── Élève de Terminale D : formations mises de côté
  await connecter('DEMO-TLE-0001');
  // La salutation du bandeau tourne selon l'heure (« Bienvenue » à la première visite de l'appareil,
  // « Bonjour / Bon après-midi / Bonsoir » ensuite) : on attend le prénom, pas sa forme.
  await nav.attendre("document.querySelector('main h1')?.textContent.includes('Koffi')");
  await nav.attendre(`${favorisDuTableauDeBord} !== undefined`);
  r.verifier(
    'Koffi : aucune formation mise de côté au départ',
    await nav.evaluer(`${favorisDuTableauDeBord} === '0'`),
  );

  // Le filtre de profil ne se pose qu'à la première ouverture « nue » du catalogue : placer cette
  // étape avant toute URL filtrée, sinon la page est déjà montée et l'effet ne se rejoue pas.
  await nav.aller(`${BASE}/catalogue`);
  await nav.attendre(`location.search.includes('domaine=SANTE') && ${contient('Tout afficher')}`);
  r.verifier('Élève avec profil : catalogue filtré par défaut sur son domaine dominant', true);
  await nav.cliquerTexte('Tout afficher', 'button');
  await nav.attendre(`!location.search.includes('domaine=SANTE')`);
  r.verifier('« Tout afficher » lève le filtre de profil', true);

  await nav.attendre(`${contient('Que faire avec mon bac D ?')} && !!document.querySelector('main article button[title]:not([disabled])')`);
  await nav.cliquerTexte('Que faire avec mon bac D ?', 'button');
  await nav.attendre(`location.search.includes('serie=D') && ${contient('accessibles avec un bac D')}`);
  r.verifier('Raccourci « Que faire avec mon bac D ? »', true);
  await nav.aller(`${BASE}/catalogue?serie=D&domaine=SANTE`);
  await nav.attendre(`${contient('Médecine générale')} && !!document.querySelector('main article button[title]:not([disabled])')`);
  await cliquerFavori('Médecine générale');
  await cliquerFavori('Pharmacie');
  await nav.attendre(`${etatFavori('Médecine générale')} === true && ${etatFavori('Pharmacie')} === true`);
  // Fiche après le BEPC mise de côté par un élève de Terminale : elle doit être signalée hors niveau
  // sur la page des vœux. La série C ne convient plus, les bacs généraux étant masqués du catalogue.
  await nav.aller(`${BASE}/catalogue?q=${encodeURIComponent('série F3')}`);
  await nav.attendre(`${contient('Baccalauréat série F3')} && !!document.querySelector('main article button[title]:not([disabled])')`);
  await cliquerFavori('Baccalauréat série F3');
  await nav.attendre(`${etatFavori('Baccalauréat série F3')} === true`);
  await nav.aller(`${BASE}/catalogue?serie=D&domaine=SANTE`);
  await nav.attendre(`${etatFavori('Médecine générale')} === true`);
  r.verifier('Cœurs enregistrés côté serveur (retrouvés après rechargement)', true);
  await nav.capture(`${OUT}/c6-catalogue-eleve.png`, false);

  await nav.aller(`${BASE}/espace-apprenant`);
  await nav.attendre(`${favorisDuTableauDeBord} === '3'`);
  r.verifier('Tableau de bord : 3 formations mises de côté', true);

  await nav.aller(`${BASE}/espace-apprenant/preferences`);
  await nav.attendre(`${contient('Étape 1 sur 3')} && ${contient('Seulement mes formations mises de côté (2)')}`);
  r.verifier(
    'Vœux : mises de côté proposées en premier, la série F3 signalée hors niveau',
    await nav.evaluer(`document.querySelector('fieldset label').textContent.includes('Mise de côté') && ${contient('Une autre formation mise de côté ne se choisit pas après le bac')}`),
  );
  await nav.cliquerTexte('Seulement mes formations mises de côté', 'button');
  await nav.attendre("document.querySelectorAll('fieldset label').length === 2");
  r.verifier('Vœux : filtre « seulement mes formations mises de côté »', true);
  await nav.capture(`${OUT}/c7-voeux-favoris.png`, false);
  await nav.cliquerTexte('Seulement mes formations mises de côté', 'button');
  await nav.saisir('#recherche-voeu', 'medecin');
  await nav.attendre("[...document.querySelectorAll('fieldset label')].some((l) => l.textContent.includes('Médecine générale'))");
  await nav.saisir('#recherche-voeu', 'pharmacien');
  await nav.attendre("[...document.querySelectorAll('fieldset label')].some((l) => l.textContent.includes('Pharmacie'))");
  r.verifier('Vœux : recherche sans accent et par métier (« pharmacien » → Pharmacie)', true);

  await nav.aller(`${BASE}/catalogue/${await idDe('UNIV-FSS-MEDECINE')}`);
  // Sans le sélecteur large, « Comparer » (aria-pressed + title aussi) était le premier bouton trouvé.
  const coeurFiche = "document.querySelector('main button[aria-pressed][title*=favoris]:not([disabled])')";
  await nav.attendre(`${coeurFiche}?.getAttribute('aria-pressed') === 'true'`);
  await nav.cliquerTexte('Mettre en favoris', 'main button');
  await nav.attendre(`${coeurFiche}.getAttribute('aria-pressed') === 'false'`);
  await nav.aller(`${BASE}/espace-apprenant`);
  await nav.attendre(`${favorisDuTableauDeBord} === '2'`);
  r.verifier('Retirée depuis la fiche : plus que 2 sur le tableau de bord', true);
  await deconnecter();

  // ── Parent : consultation
  await connecter('parent.demo@monorientation.bj');
  // La carte « Des formations à garder de côté » n'est proposée qu'après celle des pistes : il faut donc
  // que Fatou en ait. Le seed lui en donne, mais `tests/api/parcours-eleve.sh` vide `recommandations` à
  // chaque passe — le scénario dépendait en silence de ce qui avait tourné avant lui. Les pistes sont
  // donc calculées ici, par la page elle-même, qui en a le droit pour son enfant.
  await nav.aller(`${BASE}/espace-apprenant/recommandations`);
  await nav.attendre("document.querySelectorAll('main a[href^=\"/catalogue/\"]').length > 0");
  await nav.aller(`${BASE}/espace-apprenant`);
  // L'appel à l'action du vide se dit à la 3e personne : c'est l'enfant qui met de côté, le compte parent
  // n'a pas de cœur actif dans le catalogue.
  await nav.attendre(`${contient('Des formations à garder de côté')} && ${contient('Fatou peut mettre de côté')}`);
  r.verifier(
    'Parent : section « Des formations à garder de côté », adressée à Fatou',
    await nav.evaluer(`${favorisDuTableauDeBord} === '0' && ${contient('Explorer le catalogue')}`),
  );
  await deconnecter();

  // ── Mobile
  await nav.taille(390, 844, true);
  await nav.aller(`${BASE}/catalogue?serie=D`);
  await nav.attendre(`${nbCartes} > 0`);
  r.verifier(
    'Catalogue mobile sans débordement horizontal',
    await nav.evaluer(sansDebordement(390)),
    await nav.evaluer("`page ${document.documentElement.scrollWidth}/${innerWidth}`"),
  );
  await nav.capture(`${OUT}/c8-catalogue-mobile.png`, false);

  r.verifier('Aucune erreur d’hydratation', !nav.erreursConsole.some((e) => /hydrat|did not match/i.test(e)));
} catch (e) {
  r.verifier('Scénario interrompu', false, e.message);
  await nav.capture(`${OUT}/c-echec.png`).catch(() => {});
} finally {
  reinitialiser();
  if (nav.erreursConsole.length) console.log('Erreurs console :', nav.erreursConsole.slice(0, 6));
  console.log(`RÉSULTAT : ${r.bilan}`);
  await nav.fermer();
  process.exit(r.succes ? 0 : 1);
}
