import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Backpack,
  BookOpen,
  ClipboardList,
  Compass,
  GraduationCap,
  MessageCircle,
  HeartHandshake,
  Lightbulb,
  Lock,
  Search,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { ActionsHero } from '@/components/accueil/ActionsHero';
import { ApresLeBac } from '@/components/accueil/ApresLeBac';
import { CTADecouverte } from '@/components/accueil/CTADecouverte';
import { Domaines } from '@/components/accueil/Domaines';
import { Temoignages } from '@/components/accueil/Temoignages';
import { Apparition } from '@/components/animation/Apparition';
import { AccueilHeroDynamique } from '@/components/contenu/PageEditorialeDynamique';

const PROFILS: { Icone: LucideIcon; numero: string; etiquette: string; titre: string; texte: string; href: string; action: string; ton: string }[] = [
  {
    Icone: Backpack,
    numero: '01',
    etiquette: 'Élève de 4e ou 3e',
    titre: 'Après le BEPC',
    texte: 'Explore les lycées généraux, techniques, agricoles et les métiers qui te ressemblent.',
    href: '/catalogue?niveau=APRES_BEPC',
    action: 'Voir les formations',
    ton: 'vert',
  },
  {
    Icone: Compass,
    numero: '02',
    etiquette: 'Élève de 1re ou Terminale',
    titre: 'Après le bac',
    texte: 'Choisis ta série, compare les formations du supérieur et prépare tes vœux sereinement.',
    href: '/catalogue?niveau=APRES_BAC',
    action: 'Explorer le supérieur',
    ton: 'nuit',
  },
  {
    Icone: Users,
    numero: '03',
    etiquette: 'Parent ou tuteur',
    titre: 'À ses côtés',
    texte: 'Suis les résultats, valide les vœux et pose à Guido tes questions sur les métiers techniques.',
    href: '/guide#parent',
    action: 'Découvrir l’espace famille',
    ton: 'sable',
  },
];

const ETAPES: { Icone: LucideIcon; titre: string; texte: string }[] = [
  { Icone: Sparkles, titre: 'Réponds', texte: 'Un questionnaire de quelques minutes pour faire émerger ce qui te motive.' },
  { Icone: Search, titre: 'Explore', texte: 'Parcours le catalogue, compare les formations et garde tes préférées.' },
  { Icone: Lightbulb, titre: 'Découvre', texte: 'Reçois des pistes expliquées simplement, selon tes envies et tes résultats.' },
  { Icone: ClipboardList, titre: 'Décide', texte: 'Prépare tes vœux et échange avec ta famille avant de te lancer.' },
];

const GARANTIES: { Icone: LucideIcon; titre: string; texte: string; lien: string; href: string; ton: string }[] = [
  { Icone: BookOpen, titre: 'Des informations sourcées', texte: 'Chaque fiche cite ses sources. Tant qu’une information n’est pas validée, elle est clairement signalée.', lien: 'Comprendre les sources', href: '/catalogue', ton: 'vert' },
  { Icone: HeartHandshake, titre: 'La plateforme propose, tu décides', texte: 'Chaque piste est expliquée critère par critère. La décision revient à l’élève et à sa famille.', lien: 'Voir notre méthode', href: '/guide', ton: 'corail' },
  { Icone: Lock, titre: 'Un dossier protégé', texte: 'Seuls l’élève, son parent rattaché et les administrateurs habilités voient le dossier scolaire.', lien: 'En savoir plus', href: '/donnees-personnelles', ton: 'bleu' },
];

const REPERES: { Icone: LucideIcon; titre: string; texte: string; ton: string }[] = [
  { Icone: GraduationCap, titre: 'De la 4e au supérieur', texte: 'Une continuité pour chaque étape', ton: 'vert' },
  { Icone: BookOpen, titre: '+100 formations', texte: 'À découvrir dans le catalogue', ton: 'jaune' },
  { Icone: Users, titre: 'En famille', texte: 'Pour décider sans pression', ton: 'rouge' },
  { Icone: MessageCircle, titre: 'Questions en français', texte: 'Pour mieux se comprendre', ton: 'encre' },
];

function Kicker({ children, clair = false }: { children: React.ReactNode; clair?: boolean }) {
  return <span className={`mo-kicker${clair ? ' mo-kicker-light' : ''}`}>{children}</span>;
}

export default function Accueil() {
  return (
    <div className="mo-home">
      {/* Héros plein cadre, sobre : sur-titre, titre, puis les avis d'élèves en carrousel. */}
      <section className="mo-hero mo-aurora">
        <div className="mo-hero-head">
          <Apparition as="p" className="mo-hero-kicker">Ils ont trouvé leur voie</Apparition>
          <AccueilHeroDynamique titre="Choisis un chemin qui te ressemble." intro="De la 4e à la Terminale, explore les formations, comprends tes possibilités et avance avec ta famille." />
        </div>
        <div className="mo-hero-avis">
          <Apparition effet="zoom" delai={160}><Temoignages /></Apparition>
        </div>
      </section>

      <section className="mo-trouver" aria-labelledby="titre-recherche">
        <div className="mo-container">
          <Kicker>Plateforme nationale d’orientation</Kicker>
          <h2 id="titre-recherche">Trouve ta formation.</h2>
          <p className="mo-trouver-intro">Formations après le BEPC et après le bac, partout au Bénin : cherche par métier, par domaine ou par ville.</p>
          <form action="/catalogue" role="search" className="mo-search">
            <label htmlFor="recherche-accueil" className="sr-only">Rechercher une formation, un métier ou une ville</label>
            <Search size={20} aria-hidden="true" />
            <input id="recherche-accueil" name="q" type="search" placeholder="Une formation, un métier, une ville…" />
            <button type="submit">Rechercher <ArrowRight size={16} aria-hidden="true" /></button>
          </form>
          <div className="mo-hero-actions">
            <Link href="/catalogue" className="mo-hero-link">Parcourir tout le catalogue <ArrowRight size={15} aria-hidden="true" /></Link>
            <ActionsHero />
          </div>
          <div className="mo-proof-strip" aria-label="Repères de la plateforme">
            {REPERES.map(({ Icone, titre, texte }) => (
              <div key={titre} className="mo-repere">
                <span className="mo-repere-icone"><Icone size={22} strokeWidth={1.8} aria-hidden="true" /></span>
                <span className="mo-repere-texte"><strong>{titre}</strong><small>{texte}</small></span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mo-section" id="depart">
        <div className="mo-container">
          <div className="mo-section-heading">
            <Kicker>Par où commencer ?</Kicker>
            <h2>Le bon point de départ, selon ton histoire.</h2>
            <p>Pas besoin de tout savoir aujourd’hui. Choisis l’étape qui te concerne, et avance une question à la fois.</p>
          </div>
          <ul className="mo-profile-grid">
            {PROFILS.map(({ Icone, numero, etiquette, titre, texte, href, action, ton }, i) => (
              <Apparition as="li" key={titre} delai={i * 120}>
                <Link href={href} className={`mo-profile-card mo-profile-${ton}`}>
                  <div className="mo-profile-inner">
                    <div className="mo-profile-top"><span>{numero}</span><Icone size={22} aria-hidden="true" /></div>
                    <span className="mo-profile-label">{etiquette}</span>
                    <h3>{titre}</h3>
                    <p>{texte}</p>
                    <span className="mo-card-link">{action} <ArrowUpRight size={15} aria-hidden="true" /></span>
                  </div>
                </Link>
              </Apparition>
            ))}
          </ul>
          <Apparition delai={200}><ApresLeBac /></Apparition>
        </div>
      </section>

      <section className="mo-section mo-section-tight" id="catalogue">
        <div className="mo-container">
          <div className="mo-section-heading">
            <Kicker>Le catalogue en un coup d’œil</Kicker>
            <h2>Des domaines pour ouvrir le champ.</h2>
            <p>Chaque domaine rassemble des formations, des métiers et des chemins différents. Commence par ce qui t’attire.</p>
            <Link href="/catalogue" className="mo-browse-link">Voir tout le catalogue <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
          <Domaines />
        </div>
      </section>

      <section className="mo-process" id="parcours">
        <div className="mo-container">
          <div className="mo-process-panel">
            <div className="mo-process-grid">
              <div className="mo-process-intro">
                <h2>Tu n’as pas à choisir tout seul.</h2>
                <p>Mon Orientation t’aide à mettre des mots sur tes envies, puis à transformer ces envies en options concrètes.</p>
                <CTADecouverte />
              </div>
              <ol className="mo-step-list">
                {ETAPES.map(({ Icone, titre, texte }, i) => (
                  <Apparition as="li" key={titre} delai={i * 90}>
                    <div className="mo-step-card">
                      <div className="mo-step-top">
                        <span className="mo-step-icone" aria-hidden="true"><Icone size={28} strokeWidth={1.7} /></span>
                        <span className="mo-step-num">Étape 0{i + 1}</span>
                      </div>
                      <h3>{titre}</h3>
                      <p>{texte}</p>
                    </div>
                  </Apparition>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      <section className="mo-section" id="guido">
        <div className="mo-container mo-guido-grid">
          <div className="mo-guido-copy">
            <Kicker>Une question ? Écris à Guido.</Kicker>
            <h2>Parfois, il suffit de pouvoir demander.</h2>
            <p>Guido répond en français à tes questions générales sur les métiers et les formations techniques. Il ne consulte pas ton dossier scolaire.</p>
            <p className="mo-disclaimer">Réponses automatiques : vérifie les informations importantes auprès de l’établissement.</p>
            <Link href="/conseiller" className="mo-button mo-button-primary">Poser une question <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
          <Apparition effet="droite" className="mo-chat-scene">
            <figure className="mo-chat-card">
              <div className="mo-chat-inner">
                <div className="mo-chat-top"><span className="mo-guido-avatar"><img src="/images/guido-mascotte.webp" alt="" /></span><div><strong>Guido</strong><small>Guide des métiers techniques</small></div></div>
                <div className="mo-bubble mo-bubble-bot">Bonjour ! Quels métiers techniques aimerais-tu découvrir ?</div>
                <div className="mo-bubble mo-bubble-user">J’aime comprendre comment les choses fonctionnent.</div>
                <div className="mo-chat-chips"><span>Technologie</span><span>Industrie</span><span>Autre idée</span></div>
              </div>
              <figcaption>Exemple de question écrite en français</figcaption>
            </figure>
          </Apparition>
        </div>
      </section>

      <section className="mo-section mo-section-tight" id="engagements">
        <div className="mo-container">
          <div className="mo-section-heading">
            <Kicker>Nos engagements</Kicker>
            <h2>Un service public pour avancer en confiance.</h2>
            <p>Ton avenir mérite des informations claires, des choix expliqués et un espace qui respecte ta vie privée.</p>
          </div>
          <ul className="mo-trust-grid">
            {GARANTIES.map(({ Icone, titre, texte, lien, href, ton }, i) => (
              <Apparition as="li" key={titre} delai={i * 120} className={`mo-trust-card mo-trust-${ton}`}>
                <div className="mo-trust-body">
                  <span className="mo-trust-icon"><Icone size={22} aria-hidden="true" /></span>
                  <h3>{titre}</h3>
                  <p>{texte}</p>
                  <Link href={href}>{lien} <ArrowRight size={15} aria-hidden="true" /></Link>
                </div>
              </Apparition>
            ))}
          </ul>
          <p className="mo-help-line">Besoin d&apos;aide ? <Link href="/guide">Guide d&apos;utilisation</Link> · <Link href="/faq">Questions fréquentes</Link> · <Link href="/donnees-personnelles">Données personnelles</Link></p>
        </div>
      </section>

      <section className="mo-section mo-section-tight">
        <div className="mo-container">
          <Apparition className="mo-final">
            <h2>Ton orientation, une question à la fois.</h2>
            <p>Explore le catalogue librement, ou identifie-toi avec EducMaster pour retrouver ton espace et tes pistes.</p>
            <div className="mo-final-actions">
              <Link href="/catalogue" className="mo-button mo-button-ink">Explorer le catalogue <ArrowRight size={16} aria-hidden="true" /></Link>
              <Link href="/identification" className="mo-button mo-button-light">S’identifier</Link>
            </div>
          </Apparition>
        </div>
      </section>
    </div>
  );
}
