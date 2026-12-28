import { Link } from '@tanstack/react-router';
import { CGV_VERSION } from '@/ui/v2/cgv';
import { TextPage, TextSection } from './TextPage';

export function ConditionsAbonnementScreen() {
  return (
    <TextPage
      path="/conditions-abonnement"
      title="Conditions générales de vente"
      lede={<>Abonnement WordSparrow — les règles de la souscription payante.<br />Dernière mise à jour : 6 juillet 2026 — Version {CGV_VERSION}</>}
    >
      <TextSection heading="Article 1 — Objet et champ d'application">
        <p>
          Les présentes Conditions Générales de Vente (les «&nbsp;CGV&nbsp;») régissent
          exclusivement la souscription, par un consommateur, d&apos;un abonnement payant au service
          en ligne WordSparrow (le «&nbsp;Service&nbsp;»), accessible à l&apos;adresse
          https://wordsparrow.io (le «&nbsp;Site&nbsp;»).
        </p>
        <p>
          Elles s&apos;appliquent à toute commande d&apos;un Abonnement, à l&apos;exclusion de tout
          autre document. Elles complètent les{' '}
          <Link to="/mentions-legales">
            Mentions légales
          </Link>{' '}
          et la{' '}
          <Link to="/confidentialite">
            Politique de confidentialité
          </Link>{' '}
          du Site.
        </p>
        <p>
          Les CGV s&apos;adressent aux consommateurs au sens de l&apos;article liminaire du Code de
          la consommation. Le fait de souscrire un Abonnement implique l&apos;acceptation pleine et
          entière des présentes CGV, dans leur version en vigueur au jour de la commande, par une
          case à cocher dédiée.
        </p>
      </TextSection>

      <TextSection heading="Article 2 — Identité du prestataire">
        <p>
          Le Service est édité et exploité par <strong>ISHO IT</strong>, EURL au capital de
          1&nbsp;000&nbsp;€, dont le siège social est situé 32 rue Avaulée, 92240 Malakoff (France).
          Immatriculée au RCS de Nanterre sous le n° 851&nbsp;880&nbsp;401 — SIRET
          851&nbsp;880&nbsp;401&nbsp;00019 — TVA intracommunautaire FR63&nbsp;851880401. Représentée
          par son gérant, Colin Auberger. Contact : contact@wordsparrow.io. Ci-après le
          «&nbsp;Prestataire&nbsp;».
        </p>
      </TextSection>

      <TextSection heading="Article 3 — Définitions">
        <p>
          <strong>Compte</strong> : espace personnel requis pour souscrire.{' '}
          <strong>Utilisateur</strong> : toute personne accédant au Site.{' '}
          <strong>Abonné</strong> : Utilisateur ayant souscrit un Abonnement payant.{' '}
          <strong>Abonnement</strong> : contrat à durée déterminée avec reconduction tacite donnant
          accès aux fonctionnalités payantes. <strong>Contenu Abonné</strong> : fonctionnalités et
          contenus réservés aux Abonnés. <strong>Contenu numérique</strong> : le Service et le
          Contenu Abonné, fournis sans support matériel (art. L224-25-1 du Code de la consommation).
        </p>
      </TextSection>

      <TextSection heading="Article 4 — Description des offres d'abonnement">
        <p>
          Le Service propose un accès gratuit à un ensemble de grilles de mots fléchés, dont une
          archive glissante librement consultable. L&apos;Abonnement donne accès au Contenu Abonné,
          comprenant l&apos;accès à l&apos;intégralité de l&apos;archive des grilles et la génération
          de vocabulaire personnalisé.
        </p>
        <ul>
          <li>
            <strong>Mensuel</strong> — 2,00&nbsp;€ TTC / mois, reconduction tacite mensuelle.
          </li>
          <li>
            <strong>Annuel</strong> — 20,00&nbsp;€ TTC / an, reconduction tacite annuelle.
          </li>
        </ul>
        <p>
          Le descriptif détaillé et à jour de chaque offre figure sur la page de souscription du
          Site, qui prévaut en cas de divergence. Toute réduction substantielle des fonctionnalités
          d&apos;une offre en cours ouvre à l&apos;Abonné un droit de résiliation sans frais dans les
          conditions de l&apos;article 14.
        </p>
      </TextSection>

      <TextSection heading="Article 5 — Prix">
        <p>
          Les prix sont indiqués en euros, toutes taxes comprises (TVA au taux de 20&nbsp;% incluse).
          Le prix applicable est celui affiché sur la page de souscription au moment de la validation
          de la commande.
        </p>
        <p>
          Toute modification tarifaire est sans effet sur l&apos;Abonnement en cours : elle ne
          s&apos;applique qu&apos;aux nouvelles souscriptions et aux reconductions postérieures. En
          cas de hausse de prix applicable à une reconduction, l&apos;Abonné en est informé sur
          support durable au plus tard un (1) mois avant l&apos;échéance, et peut résilier sans frais
          avant la prise d&apos;effet du nouveau tarif.
        </p>
      </TextSection>

      <TextSection heading="Article 6 — Création de compte">
        <p>
          La souscription suppose la création préalable d&apos;un Compte. L&apos;Utilisateur garantit
          l&apos;exactitude des informations fournies. Les identifiants sont personnels et
          confidentiels ; tout partage du Compte ou des accès réservés aux Abonnés avec un tiers est
          interdit.
        </p>
      </TextSection>

      <TextSection heading="Article 7 — Processus de commande et conclusion du contrat">
        <p>
          La commande se déroule ainsi : (1) sélection de l&apos;offre ; (2) connexion ou création du
          Compte ; (3) affichage d&apos;un récapitulatif détaillé (offre, prix TTC, périodicité, date
          de premier prélèvement, conditions de reconduction) ; (4) acceptation des présentes CGV et,
          le cas échéant, expression du consentement relatif au droit de rétractation (art. 13) ; (5)
          validation du paiement.
        </p>
        <p>
          Conformément à l&apos;article 1127-2 du Code civil, l&apos;Abonné peut vérifier le détail de
          sa commande et corriger d&apos;éventuelles erreurs avant de la confirmer définitivement
          («&nbsp;double clic&nbsp;»). La validation du paiement forme le contrat. Un courriel de
          confirmation récapitulant la commande et l&apos;accès aux présentes CGV est adressé à
          l&apos;Abonné sur support durable ; le contrat est archivé par le Prestataire et peut être
          communiqué à l&apos;Abonné sur demande.
        </p>
      </TextSection>

      <TextSection heading="Article 8 — Paiement">
        <p>
          Le paiement s&apos;effectue en ligne via le prestataire de paiement sécurisé Mollie (Mollie
          B.V.). Le Prestataire n&apos;a pas accès aux données bancaires complètes de l&apos;Abonné et
          ne les conserve pas. L&apos;Abonnement donnant lieu à reconduction tacite, l&apos;Abonné
          autorise le Prestataire, via Mollie, à prélever automatiquement le montant à chaque
          échéance, jusqu&apos;à résiliation.
        </p>
        <p>
          En cas d&apos;échec de paiement, le Prestataire peut suspendre l&apos;accès au Contenu
          Abonné après information de l&apos;Abonné. À défaut de régularisation dans un délai
          raisonnable, l&apos;Abonnement peut être résilié de plein droit.
        </p>
      </TextSection>

      <TextSection heading="Article 9 — Durée, prise d'effet et reconduction tacite">
        <p>
          L&apos;Abonnement prend effet à la validation du paiement, pour la durée de la période
          choisie (mensuelle ou annuelle). Il est reconduit tacitement à chaque échéance pour une
          durée identique, sauf résiliation dans les conditions de l&apos;article 14.
        </p>
        <p>
          Information légale (art. L215-1 et s. du Code de la consommation) : le Prestataire informe
          l&apos;Abonné, par écrit et sur support durable, au plus tôt trois (3) mois et au plus tard
          un (1) mois avant le terme de la période en cours, de la faculté de ne pas reconduire
          l&apos;Abonnement. À défaut, l&apos;Abonné peut résilier gratuitement à tout moment à
          compter de la reconduction ; les sommes versées pour une période postérieure à la
          résiliation lui sont remboursées, déduction faite de l&apos;exécution jusqu&apos;à la
          résiliation.
        </p>
      </TextSection>

      <TextSection heading="Article 10 — Fourniture du Service et disponibilité">
        <p>
          Le Contenu Abonné est accessible immédiatement après la souscription, sous réserve de
          l&apos;article 13. Le Prestataire est tenu d&apos;une obligation de moyens quant à
          l&apos;accessibilité et au bon fonctionnement du Service, sans garantir un fonctionnement
          ininterrompu.
        </p>
        <p>
          Le Prestataire peut suspendre temporairement l&apos;accès pour maintenance. Une
          indisponibilité prolongée qui lui est imputable pourra donner lieu à une prolongation de
          l&apos;Abonnement à due proportion. Il n&apos;est pas responsable des interruptions dues à
          un cas de force majeure, au fait d&apos;un tiers ou aux équipements de l&apos;Abonné.
        </p>
      </TextSection>

      <TextSection heading="Article 11 — Garantie légale de conformité">
        <p>
          Le Contenu Abonné est fourni conformément aux articles L224-25-1 et suivants du Code de la
          consommation relatifs à la garantie légale de conformité des contenus et services
          numériques. En cas de défaut de conformité, l&apos;Abonné a droit à la mise en conformité,
          ou à défaut à une réduction du prix ou à la résiliation. Cette garantie s&apos;applique
          indépendamment des présentes CGV et sans frais pour l&apos;Abonné.
        </p>
      </TextSection>

      <TextSection heading="Article 12 — Obligations de l'Abonné">
        <p>
          L&apos;Abonné s&apos;engage à utiliser le Service conformément à sa destination ; à ne pas
          partager, revendre ni mettre à disposition de tiers son accès ; à ne pas extraire,
          reproduire ou réutiliser de manière systématique ou substantielle les grilles, définitions
          ou bases de données (voir art. 15) ; et à ne pas porter atteinte à la sécurité ou à
          l&apos;intégrité du Service. Tout manquement grave peut entraîner la suspension ou la
          résiliation dans les conditions de l&apos;article 14.
        </p>
      </TextSection>

      <TextSection heading="Article 13 — Droit de rétractation">
        <p>
          En principe, l&apos;Abonné dispose d&apos;un délai de quatorze (14) jours à compter de la
          conclusion du contrat pour exercer son droit de rétractation, sans motif ni pénalité (art.
          L221-18 du Code de la consommation). Le formulaire type figure en Annexe 1.
        </p>
        <p>
          Renonciation en cas d&apos;accès immédiat (art. L221-28, 13° du Code de la consommation) :
          le Contenu Abonné étant un contenu numérique fourni sans support matériel dont
          l&apos;exécution commence immédiatement, l&apos;Abonné qui demande un accès immédiat est
          invité, lors de la commande, à (1) donner son accord exprès et préalable au commencement de
          l&apos;exécution avant la fin du délai de rétractation, et (2) reconnaître expressément
          renoncer à son droit de rétractation. Ce double consentement est recueilli par une case à
          cocher dédiée.
        </p>
        <p>
          Lorsque ces conditions sont réunies, l&apos;Abonné perd son droit de rétractation dès le
          début de la fourniture du Contenu Abonné ; la confirmation de cet accord lui est adressée
          sur support durable. Le Contenu Abonné étant fourni immédiatement, ce double consentement
          conditionne la validation de la commande : à défaut, l&apos;Abonnement ne peut être
          souscrit. L&apos;Abonné demeure libre de ne pas souscrire.
        </p>
      </TextSection>

      <TextSection heading="Article 14 — Résiliation">
        <p>
          <strong>14.1 — Résiliation par l&apos;Abonné (art. L215-1-1).</strong> L&apos;Abonné peut
          résilier son Abonnement à tout moment, gratuitement, au moyen de la fonctionnalité de
          résiliation en ligne accessible depuis son Compte. Cette fonctionnalité est accessible de
          manière directe et permanente et ne requiert aucune démarche plus contraignante que la
          souscription. Un récapitulatif est présenté avant validation, et la réception de la demande
          ainsi que la date de fin d&apos;effet sont confirmées sur support durable. La résiliation
          prend effet au terme de la période d&apos;abonnement en cours déjà réglée ; aucun
          remboursement de la période en cours n&apos;est dû, sous réserve des articles 5, 9, 11 et
          des dispositions légales impératives.
        </p>
        <p>
          <strong>14.2 — Résiliation par le Prestataire.</strong> Le Prestataire peut résilier de
          plein droit en cas de manquement grave de l&apos;Abonné (notamment art. 12) ou de défaut de
          paiement non régularisé, après mise en demeure restée sans effet pendant un délai
          raisonnable.
        </p>
      </TextSection>

      <TextSection heading="Article 15 — Propriété intellectuelle">
        <p>
          L&apos;ensemble des éléments du Service (grilles, définitions, contenus éditoriaux, marques,
          logos, interface, code) demeure la propriété exclusive du Prestataire ou de ses ayants
          droit. La base de données est protégée au titre du droit sui generis du producteur (art.
          L341-1 et s. du Code de la propriété intellectuelle) : toute extraction ou réutilisation
          substantielle est interdite. L&apos;Abonnement confère un droit d&apos;accès et d&apos;usage
          personnel, non exclusif et non transférable, pour la durée de l&apos;Abonnement.
        </p>
      </TextSection>

      <TextSection heading="Article 16 — Données personnelles">
        <p>
          Le responsable du traitement est ISHO IT (coordonnées à l&apos;article 2). Le traitement est
          décrit dans la{' '}
          <Link to="/confidentialite">
            Politique de confidentialité
          </Link>
          , qui précise les finalités, bases légales, durées de conservation et destinataires, ainsi
          que les droits de l&apos;Abonné (accès, rectification, effacement, opposition, portabilité,
          limitation). Pour toute question ou pour exercer ses droits, l&apos;Abonné peut écrire à
          contact@wordsparrow.io. Il dispose également du droit d&apos;introduire une réclamation
          auprès de la CNIL.
        </p>
      </TextSection>

      <TextSection heading="Article 17 — Modification des CGV">
        <p>
          Le Prestataire peut modifier les présentes CGV ; les CGV applicables sont celles en vigueur
          au jour de la commande ou de la reconduction. En cas de modification substantielle affectant
          un Abonnement en cours, l&apos;Abonné en est informé sur support durable avant sa prochaine
          échéance et peut, à défaut d&apos;acceptation, résilier sans frais avant la date
          d&apos;effet de la nouvelle version.
        </p>
      </TextSection>

      <TextSection heading="Article 18 — Réclamation et médiation">
        <p>
          Pour toute réclamation, l&apos;Abonné est invité à contacter préalablement le Prestataire à
          contact@wordsparrow.io afin de rechercher une solution amiable.
        </p>
        <p>
          Conformément aux articles L611-1 et suivants du Code de la consommation, l&apos;Abonné peut
          recourir gratuitement à un médiateur de la consommation dans les conditions suivantes :
        </p>
        <p>
          «&nbsp;En cas de litige entre le professionnel et le consommateur, ceux-ci
          s&apos;efforceront de trouver une solution amiable.
        </p>
        <p>
          A défaut d&apos;accord amiable, le consommateur a la possibilité de saisir gratuitement le
          médiateur de la consommation dont relève le professionnel, à savoir l&apos;AME CONSO, dans
          un délai d&apos;un an à compter de la réclamation écrite adressée au professionnel.
        </p>
        <p>La saisine du médiateur de la consommation devra s&apos;effectuer :</p>
        <ul>
          <li>
            soit en complétant le formulaire prévu à cet effet sur le site internet de
            l&apos;AME CONSO :{' '}
            <a
             
              href="https://www.mediationconso-ame.com"
              target="_blank"
              rel="noopener noreferrer"
            >
              www.mediationconso-ame.com
            </a>{' '}
            ;
          </li>
          <li>
            soit par courrier adressé à l&apos;AME CONSO, 197 Boulevard Saint-Germain - 75007
            PARIS.&nbsp;»
          </li>
        </ul>
        <p>
          Pour les litiges transfrontaliers, les consommateurs résidant dans l&apos;Union européenne
          peuvent s&apos;adresser au Centre Européen des Consommateurs France.
        </p>
      </TextSection>

      <TextSection heading="Article 19 — Droit applicable et juridiction">
        <p>
          Les présentes CGV sont soumises au droit français. À défaut de résolution amiable, tout
          litige relève des tribunaux compétents ; le consommateur peut notamment saisir la
          juridiction du lieu où il demeurait au moment de la conclusion du contrat (art. R631-3 du
          Code de la consommation).
        </p>
      </TextSection>

      <TextSection heading="Article 20 — Dispositions diverses">
        <p>
          La nullité d&apos;une stipulation n&apos;affecte pas la validité des autres. Le fait de ne
          pas se prévaloir d&apos;un manquement ne vaut pas renonciation à s&apos;en prévaloir
          ultérieurement. Les présentes CGV, avec les documents auxquels elles renvoient, expriment
          l&apos;intégralité de l&apos;accord entre les parties relatif à l&apos;Abonnement.
        </p>
      </TextSection>

      <TextSection heading="Annexe 1 — Formulaire type de rétractation">
        <p>
          (À compléter et renvoyer uniquement si vous souhaitez vous rétracter du contrat, et sous
          réserve de ne pas avoir renoncé à ce droit conformément à l&apos;article 13.)
        </p>
        <p>
          À l&apos;attention d&apos;ISHO IT — 32 rue Avaulée, 92240 Malakoff — contact@wordsparrow.io :
          je vous notifie par la présente ma rétractation du contrat portant sur l&apos;abonnement au
          service WordSparrow — commandé le [date], nom du consommateur [nom], adresse [adresse], date
          [date].
        </p>
      </TextSection>
    </TextPage>
  );
}
