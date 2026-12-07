/**
 * Avis d'élèves et de parents affichés dans le carrousel de l'accueil (components/accueil/Temoignages.tsx).
 *
 * ⚠️ CONTENU ILLUSTRATIF — à remplacer avant toute mise en production.
 * Les prénoms, citations et chiffres ci-dessous servent à présenter la maquette. Ils ne proviennent pas
 * d'utilisateurs réels. Avant publication : recueillir de vrais témoignages avec le consentement écrit de
 * l'élève (et de son responsable légal s'il est mineur), y compris pour la photo. Les photos réutilisent
 * les visuels de filière existants (recadrés), pas des portraits des personnes citées.
 */
export interface Temoignage {
  id: string;
  /** Grand chiffre ou résultat mis en avant en haut de la carte. */
  resultat: string;
  citation: string;
  prenom: string;
  /** Classe ou statut + ville. */
  profil: string;
  /** Mot affiché en surimpression sur la photo (domaine choisi). */
  marque: string;
  photo: string;
  /** Cadrage de la photo (object-position) pour garder le visage dans une carte étroite. */
  cadrage: string;
}

export const TEMOIGNAGES_ILLUSTRATIFS = true;

export const TEMOIGNAGES: Temoignage[] = [
  {
    id: 'aicha',
    resultat: '5 minutes pour y voir clair',
    citation: 'J’hésitais entre trois filières. Le questionnaire m’a montré pourquoi le numérique me ressemblait vraiment.',
    prenom: 'Aïcha',
    profil: 'Terminale C · Cotonou',
    marque: 'Numérique.',
    photo: '/images/card-numerique.webp',
    cadrage: '28% 30%',
  },
  {
    id: 'grace',
    resultat: 'Du BEPC au lycée technique',
    citation: 'Je ne savais pas qu’un lycée technique existait près de chez moi. Aujourd’hui je prépare la mécanique industrielle.',
    prenom: 'Grâce',
    profil: '3e · Parakou',
    marque: 'Industrie.',
    photo: '/images/card-industrie.webp',
    cadrage: '50% 30%',
  },
  {
    id: 'hounkpatin',
    resultat: 'Des vœux choisis en famille',
    citation: 'Je suis les résultats de ma fille et on prépare ses vœux ensemble, sans se disputer.',
    prenom: 'Mme Hounkpatin',
    profil: 'Parent · Bohicon',
    marque: 'Famille.',
    photo: '/images/card-gestion.webp',
    cadrage: '78% 30%',
  },
  {
    id: 'fadilath',
    resultat: '3 formations comparées en une soirée',
    citation: 'Le comparateur m’a évité des semaines de recherches. J’ai tout vu côte à côte : accès, durée, débouchés.',
    prenom: 'Fadilath',
    profil: 'Terminale D · Porto-Novo',
    marque: 'BTP.',
    photo: '/images/card-btp.webp',
    cadrage: '72% 25%',
  },
  {
    id: 'mariam',
    resultat: 'Une question à Guido, un déclic',
    citation: 'Je ne connaissais pas la topographie. Guido m’a expliqué le métier simplement, puis j’ai trouvé la formation.',
    prenom: 'Mariam',
    profil: 'Terminale E · Natitingou',
    marque: 'Topographie.',
    photo: '/images/card-topographie.webp',
    cadrage: '34% 30%',
  },
  {
    id: 'esther',
    resultat: '4 lycées agricoles près de chez elle',
    citation: 'Mes parents cultivent la terre. J’ai découvert que je pouvais en faire un vrai métier, avec un diplôme.',
    prenom: 'Esther',
    profil: '3e · Djougou',
    marque: 'Agriculture.',
    photo: '/images/card-agriculture.webp',
    cadrage: '58% 30%',
  },
  {
    id: 'rachidatou',
    resultat: 'Une piste à laquelle je n’avais pas pensé',
    citation: 'J’aime la nature et les sciences. La plateforme m’a proposé l’environnement, et chaque piste était expliquée.',
    prenom: 'Rachidatou',
    profil: 'Terminale D · Abomey-Calavi',
    marque: 'Environnement.',
    photo: '/images/card-environnement.webp',
    cadrage: '45% 25%',
  },
  {
    id: 'nadege',
    resultat: 'Le sport, aussi une formation',
    citation: 'Je voulais devenir coach. J’ai trouvé les formations qui y mènent et les séries acceptées.',
    prenom: 'Nadège',
    profil: 'Première · Lokossa',
    marque: 'Sport.',
    photo: '/images/card-sport.webp',
    cadrage: '50% 25%',
  },
];
