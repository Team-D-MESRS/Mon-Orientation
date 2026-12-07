import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lancerNavigateur, rapporteur } from './cdp.mjs';

const BASE = process.env.FRONT_URL ?? 'http://localhost:3000';
const BASE_URL_CAPTURES = new URL('./captures', import.meta.url);
const OUT = process.argv[2] ?? fileURLToPath(BASE_URL_CAPTURES);
mkdirSync(OUT, { recursive: true });
const nav = await lancerNavigateur();
const r = rapporteur();
const texte = (sel) => `(document.querySelector(${JSON.stringify(sel)})?.textContent ?? '')`;
const contient = (t) => `document.body.textContent.includes(${JSON.stringify(t)})`;

const sql = (requete) =>
  execSync(`docker exec -i ${process.env.PG_CONTAINER ?? 'mo-postgres'} psql -U mo_user -d mon_orientation -q`, { input: requete });
// Le scénario saisit des vœux et fait remplir le questionnaire à Adama (jusqu'à son mot de passe). Sans
// ce rappel, une 2e passe trouvait des dossiers déjà remplis — et « Commencer » devenu « Continuer ».
const reinitialiser = () =>
  sql(`delete from preferences where apprenant_nip like 'DEMO-%';
delete from favoris where apprenant_nip like 'DEMO-%';
delete from recommandations where apprenant_nip like 'DEMO-%';
delete from decouvertes where apprenant_nip = 'DEMO-4E-0001';
delete from utilisateurs where nip = 'DEMO-4E-0001';`);

// Mot de passe par défaut : celui des comptes de démonstration déjà créés (Fatou, Koffi, parent, DGES).
// Adama n'a pas encore de compte après une réinitialisation : sa 1re identification prend sa date de
// naissance comme mot de passe fictif, qui devient ensuite son mot de passe réel.
async function connecter(identifiant, cible, motDePasse = 'Demo2026!') {
  await nav.aller(`${BASE}/identification`);
  await nav.attendre("!!document.querySelector('#identifiant')");
  await nav.saisir('#identifiant', identifiant);
  await nav.saisir('#password', motDePasse);
  await nav.cliquer('button[type=submit]');
  await nav.attendre(`location.pathname === ${JSON.stringify(cible)}`);
}
async function deconnecter() {
  await nav.cliquerTexte('Déconnexion', 'header button');
  await nav.attendre("location.pathname === '/' && !localStorage.getItem('refreshToken')");
}
async function choisirVoeu(recherche, libelle) {
  await nav.attendre("!!document.querySelector('#recherche-voeu')");
  await nav.saisir('#recherche-voeu', recherche);
  await nav.attendre(`[...document.querySelectorAll('fieldset label')].some((l) => l.textContent.includes(${JSON.stringify(libelle)}))`);
  await nav.cliquerTexte(libelle, 'fieldset label');
  await nav.cliquerTexte('Enregistrer et continuer', 'button');
}
// Dernière étape en 3e (fiche unique d'inscription) : un établissement, pas un 3e choix de spécialité — pas de recherche.
async function choisirEtablissement(libelle) {
  await nav.attendre(`[...document.querySelectorAll('fieldset label')].some((l) => l.textContent.includes(${JSON.stringify(libelle)}))`);
  await nav.cliquerTexte(libelle, 'fieldset label');
  await nav.cliquerTexte('Enregistrer et continuer', 'button');
}
// Le questionnaire se parcourt un écran par question (24 échelles RIASEC puis 7 écrans de choix, soit 31) :
// à chaque écran, on répond — « 4 – Un peu » sur une échelle, le premier choix sinon — puis on avance.
async function repondreEcranCourant() {
  if (await nav.evaluer("!!document.querySelector('#metier-envisage')")) {
    await nav.saisir('#metier-envisage', 'Mécanicien automobile');
    return;
  }
  // Seuls les écrans RIASEC portent [data-id-question] : les écrans de choix (style de travail,
  // statut, internat…) sont le conteneur du titre de question. Sans ce repli, aucun bouton trouvé,
  // donc aucune réponse, et « Suivant » restait désactivé.
  await nav.evaluer(`(() => {
    const zone = document.querySelector('[data-id-question]') ?? document.querySelector('main h3')?.parentElement;
    const boutons = [...(zone?.querySelectorAll('button') ?? [])];
    if (!boutons.length) return 'libre';
    const echelle = boutons.find((b) => b.textContent.trim().startsWith('4'));
    (echelle ?? boutons.find((b) => b.getAttribute('aria-checked') !== 'true') ?? boutons[0]).click();
    return 'choix';
  })()`);
}
const SUIVANT = "[...document.querySelectorAll('main button')].find((x) => x.textContent.trim() === 'Suivant')";
const TITRE_ECRAN = "(document.querySelector('main h3')?.textContent ?? '')";
const patienter = (ms) => new Promise((res) => setTimeout(res, ms));
async function parcourirQuestionnaire() {
  await nav.cliquerTexte('Commencer', 'main button');
  await nav.attendre("!!document.querySelector('main h3')");
  // Le groupe d'échelles doit être un vrai radiogroup : nommé par sa question, enfants en role=radio,
  // un seul arrêt de tabulation (les flèches font le reste). Chacune de ces trois choses manquait avant
  // que le rôle soit annoncé sur de simples boutons `aria-pressed`.
  const semantique = await nav.evaluer(`(() => {
    const g = document.querySelector('[role=radiogroup]');
    const o = [...(g?.children ?? [])];
    return {
      nomme: !!g && document.getElementById(g.getAttribute('aria-labelledby'))?.textContent === document.querySelector('main h3')?.textContent,
      radios: o.length > 0 && o.every((e) => e.getAttribute('role') === 'radio' && e.hasAttribute('aria-checked')),
      unArret: o.filter((e) => e.tabIndex === 0).length === 1,
    };
  })()`);
  r.verifier(
    'Questionnaire : échelles en radios nommées, avec un seul arrêt de tabulation',
    semantique.nomme && semantique.radios && semantique.unArret,
    JSON.stringify(semantique),
  );
  let dernier = '';
  for (let i = 0; i < 45; i += 1) {
    await repondreEcranCourant();
    // La réponse passe par l'état React : « Suivant » ne se réactive qu'au rendu qui suit.
    await nav.attendre(`${SUIVANT}?.disabled === false`, 8000).catch(async () => {
      throw new Error(`questionnaire : « Suivant » reste désactivé sur « ${await nav.evaluer(TITRE_ECRAN)} »`);
    });
    dernier = await nav.evaluer(TITRE_ECRAN);
    // allerA() ignore deux navigation à moins de 300 ms d'intervalle (garde anti-double-clic) : sans
    // cette pause, un clic sur deux passait à travers et le titre ne bougeait pas.
    for (let tentative = 0; tentative < 3; tentative += 1) {
      await nav.evaluer(`${SUIVANT}?.click(); true`);
      await patienter(350);
      // Soit l'écran suivant a rendu son titre, soit il n'y a plus de « Suivant » : écran de vérification.
      if (await nav.evaluer(`!${SUIVANT} || ${TITRE_ECRAN} !== ${JSON.stringify(dernier)}`)) break;
    }
    if (await nav.evaluer(`!${SUIVANT}`)) return true;
    if (await nav.evaluer(TITRE_ECRAN) === dernier) throw new Error(`questionnaire : bloqué sur « ${dernier} »`);
  }
  throw new Error(`questionnaire : 45 écrans sans écran de vérification (dernier : ${dernier})`);
}

try {
  reinitialiser();
  await nav.taille(1280, 900);

  // Élève de 3e : tableau de bord
  await connecter('DEMO-3E-0001', '/espace-apprenant');
  await nav.attendre(contient('Moyenne générale'));
  // Le titre du bandeau est la salutation (elle tourne selon l'heure et la 1re visite) ; « Mon espace »
  // est l'œil-de-biche au-dessus, « Dossier de démonstration » la note du cadre.
  r.verifier(
    'Fatou : tableau de bord',
    await nav.evaluer(`${texte('main h1')}.includes('Fatou') && ${texte('main p')} === 'Mon espace' && ${contient('Dossier de démonstration')} && ${contient('13,2')}`),
    await nav.evaluer(`${texte('main h1')}`),
  );
  // Identité, classe, département et NIP dans l'en-tête uniquement (plus de carte « Profil » qui les répétait)
  r.verifier(
    'En-tête avec le département, NIP affiché une seule fois',
    await nav.evaluer(`${texte('main h1 + p')}.includes('Littoral') && document.querySelector('main').textContent.split('DEMO-3E-0001').length === 2`),
  );
  // Vœux + mises de côté remis à vide : la 1re piste calculée ayant été effacée avec elles, le bandeau
  // « Votre prochaine étape » pointe sur les pistes, pas encore sur le cœur du catalogue.
  await nav.attendre(contient('Votre prochaine étape'));
  const prochaineEtape =
    "[...document.querySelectorAll('main p')].find((p) => p.textContent.trim() === 'Votre prochaine étape')?.nextElementSibling?.textContent ?? ''";
  r.verifier(
    'Prochaine étape : le dossier vide propose de calculer ses premières pistes',
    await nav.evaluer(`${prochaineEtape} === 'Tes premières pistes'`),
    await nav.evaluer(prochaineEtape),
  );
  await nav.capture(`${OUT}/b2-tableau-de-bord.png`);

  // Saisie des vœux en 3 étapes : 2 choix de spécialité classés + 1 établissement (fiche unique d'inscription)
  await nav.aller(`${BASE}/espace-apprenant/preferences`);
  await nav.attendre(contient('Étape 1 sur 3'));
  await nav.capture(`${OUT}/b2-voeux-etape1.png`, false);
  // Vœux techniques : les bacs généraux sont masqués du catalogue et ne sont plus proposés en 3e
  await choisirVoeu('série F3', 'Baccalauréat série F3');
  await nav.attendre(contient('Étape 2 sur 3'));
  await choisirVoeu('série G2', 'Baccalauréat série G2');
  await nav.attendre(contient('Étape 3 sur 3'));
  r.verifier("Dernière étape : choix d'un établissement, pas un 3e choix de spécialité", await nav.evaluer(contient('Ton établissement')));
  // LTP Coulibaly (Cotonou) dispense F3 et G2 : les deux spécialités choisies
  await choisirEtablissement('LTP Coulibaly');
  await nav.attendre(contient('Tes vœux pour la 3e'));
  r.verifier(
    'Vœux : récapitulatif des 2 choix et de l’établissement',
    await nav.evaluer(`document.querySelectorAll('main ol > li').length === 2 && ${contient('Baccalauréat série F3')} && ${contient('LTP Coulibaly')}`),
  );
  await nav.saisir('#motivation', "J'aime les mathématiques et la physique.");
  await nav.cliquerTexte('Enregistrer mes vœux', 'button');
  await nav.attendre(contient('Vœux enregistrés'));
  r.verifier('Vœux enregistrés, aucune validation parent requise', await nav.evaluer(`${contient('Vœux enregistrés')} && !${contient('validation')}`));
  await nav.capture(`${OUT}/b2-voeux-recap.png`);

  // Recommandations
  await nav.aller(`${BASE}/espace-apprenant/recommandations`);
  await nav.attendre("document.querySelectorAll('main ol > li').length > 0");
  r.verifier('Recommandations : 1er choix repéré et expliqué', await nav.evaluer(`${contient('Ton 1er choix')} && ${contient('matières clés')}`), `${await nav.evaluer("document.querySelectorAll('main ol > li').length")} pistes`);
  await nav.capture(`${OUT}/b2-recommandations.png`);

  // Mobile : notes et recommandations
  await nav.taille(390, 844, true);
  await nav.aller(`${BASE}/espace-apprenant/notes`);
  await nav.attendre("document.querySelectorAll('tbody tr').length > 0");
  // En émulation mobile, un contenu trop large élargit la fenêtre (innerWidth > 390) : on compare à la largeur de l'écran
  r.verifier('Notes : 7 matières, sans débordement horizontal de la page', await nav.evaluer("document.querySelectorAll('tbody tr').length === 7 && innerWidth === 390 && document.documentElement.scrollWidth <= 390"), await nav.evaluer("`scrollWidth ${document.documentElement.scrollWidth} / ${innerWidth}`"));
  await nav.capture(`${OUT}/b2-notes-mobile.png`);
  await nav.aller(`${BASE}/espace-apprenant/recommandations`);
  await nav.attendre("document.querySelectorAll('main ol > li').length > 0");
  r.verifier('Recommandations mobile sans débordement', await nav.evaluer('innerWidth === 390 && document.documentElement.scrollWidth <= 390'), await nav.evaluer("`scrollWidth ${document.documentElement.scrollWidth} / ${innerWidth}`"));
  await nav.capture(`${OUT}/b2-recommandations-mobile.png`);
  await nav.taille(1280, 900);
  await deconnecter();

  // Parent : consultation des vœux (lecture seule, aucune validation à faire — fonctionnalité retirée)
  await connecter('parent.demo@monorientation.bj', '/espace-apprenant');
  await nav.attendre(contient('Suivi de Fatou'));
  r.verifier('Parent : suivi de Fatou', true);
  await nav.aller(`${BASE}/espace-apprenant/preferences`);
  await nav.attendre(contient('Vœux de Fatou'));
  r.verifier('Parent : vœux de Fatou visibles, sans bouton de validation', await nav.evaluer("!document.body.textContent.includes('Valider')"));
  await nav.capture(`${OUT}/b2-parent-voeux.png`);
  await deconnecter();

  // Terminale D : pistes du supérieur
  await connecter('DEMO-TLE-0001', '/espace-apprenant');
  await nav.aller(`${BASE}/espace-apprenant/recommandations`);
  await nav.attendre("document.querySelectorAll('main ol > li').length > 0");
  r.verifier('Koffi (Tle D) : pistes du supérieur compatibles avec sa série', await nav.evaluer(`${contient('Ta série (D) est admise')} && !${contient('ne fait pas partie des séries admises')}`), await nav.evaluer("[...document.querySelectorAll('main ol > li h3')].map((h) => h.textContent).join(' | ')"));
  await nav.capture(`${OUT}/b2-terminale.png`);
  await deconnecter();

  // Adama (4e) : le parcours sans mur. Le compte n'existe qu'après sa 1re identification (sa date de
  // naissance sert de mot de passe fictif) et son dossier n'a pas de questionnaire. Depuis la
  // suppression de MurDecouverte (7db4cf4), plus aucune page n'est bloquée : le tableau de bord et le
  // catalogue restent ouverts, l'invitation à se faire connaître remplace le message de blocage.
  await connecter('DEMO-4E-0001', '/espace-apprenant', '2012-07-08');
  await nav.attendre(contient('Ton profil de découverte'));
  r.verifier(
    'Sans questionnaire : tableau de bord ouvert, invitation au lieu du blocage',
    await nav.evaluer(`${contient('Commencer le questionnaire')} && !${contient("Cette fonctionnalité n'est pas encore accessible")}`),
  );
  await nav.capture(`${OUT}/b2-decouverte-bloque.png`, false);

  await nav.aller(`${BASE}/catalogue`);
  // Le filtre de niveau s'écrit dans l'adresse après la lecture du palier : on l'attend ici plutôt que
  // de tester l'URL dès l'apparition des cartes, qui ne dépend pas de ce filtre.
  await nav.attendre("location.pathname === '/catalogue' && location.search.includes('niveau=APRES_BEPC') && document.querySelectorAll('main article').length > 0");
  r.verifier(
    'Le catalogue reste consultable avant le questionnaire, filtré sur le niveau du palier (4e → après le BEPC)',
    await nav.evaluer("location.pathname === '/catalogue'"),
    await nav.evaluer('location.search'),
  );
  await nav.capture(`${OUT}/b2-decouverte-catalogue-bloque.png`, false);

  await nav.aller(`${BASE}/espace-apprenant/decouverte`);
  await nav.attendre(contient('Apprenons à mieux te connaître'));
  await nav.capture(`${OUT}/b2-decouverte-etape1.png`, false);

  await parcourirQuestionnaire();
  await nav.cliquerTexte('Enregistrer mes réponses', 'button');
  // 1er remplissage : la page bascule sur l'écran de confirmation (lecture du profil) plutôt que sur
  // l'alerte « Réponses enregistrées » réservée aux modifications d'un profil déjà enregistré.
  await nav.attendre(contient('Merci, ton profil est prêt'));
  r.verifier(
    'Questionnaire enregistré : confirmation avec la lecture du profil',
    await nav.evaluer(`${contient('Profil enregistré')} && ${contient('Tendances principales')}`),
  );
  await nav.capture(`${OUT}/b2-decouverte-enregistre.png`, false);

  await nav.cliquerTexte('Accéder à mon tableau de bord', 'button');
  await nav.attendre("location.pathname === '/espace-apprenant'");
  await nav.aller(`${BASE}/espace-apprenant/recommandations`);
  await nav.attendre("document.querySelectorAll('main ol > li').length > 0");
  r.verifier(
    'Pistes débloquées après le questionnaire : le critère intérêt a des données, plus jamais l’invitation à le remplir',
    await nav.evaluer(`!${contient('Pas encore de recommandation')}`),
    await nav.evaluer("[...document.querySelectorAll('main ol > li h3')].map((h) => h.textContent).join(' | ')"),
  );
  await nav.capture(`${OUT}/b2-decouverte-pistes.png`);
  await deconnecter();
} catch (e) {
  r.verifier('Scénario interrompu', false, e.message);
  await nav.capture(`${OUT}/b2-echec.png`).catch(() => {});
} finally {
  reinitialiser();
  if (nav.erreursConsole.length) console.log('Erreurs console :', nav.erreursConsole.slice(0, 6));
  console.log(`RÉSULTAT : ${r.bilan}`);
  await nav.fermer();
  process.exit(r.succes ? 0 : 1);
}
