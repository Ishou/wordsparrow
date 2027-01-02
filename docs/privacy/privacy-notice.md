# Politique de confidentialité

> Détail du texte que lisent les joueurs sur `/confidentialite`
> (`frontend/src/ui/texts/ConfidentialiteScreen.tsx`, seul texte publié).
> Toute modification du traitement de données met à jour les deux, avant ou
> pendant le PR qui introduit le changement.

## En bref

WordSparrow (mots fléchés en ligne) collecte le strict minimum nécessaire pour
faire fonctionner le service. Aucun compte obligatoire (la connexion, par
Google ou par e-mail, est facultative), aucun cookie publicitaire, aucun partage avec des
annonceurs. Vous pouvez à tout moment supprimer votre compte depuis la page
`/confidentialite`.

## Responsable du traitement

WordSparrow est édité par ISHO IT, responsable du traitement, contact :
`contact@wordsparrow.io`. Toute demande relative à vos données peut être
adressée à cette adresse.

## Données traitées

| Donnée | Pourquoi | Combien de temps |
|---|---|---|
| Identifiant de session (UUID v7) dans `localStorage` | Identifier votre session, tenir votre place dans les parties à plusieurs | Jusqu'à effacement |
| Clé de session aléatoire dans `localStorage` ; le serveur n'en garde qu'une empreinte (SHA-256) | Vérifier qu'une demande faite au nom de votre session vient bien de votre navigateur (parties à plusieurs, groupes d'amis) | Clé : jusqu'à effacement. Empreinte : jusqu'à effacement, ou 30 jours au plus après votre dernière partie, et tant que vous êtes dans un groupe |
| Pseudonyme | Affichage en multijoueur | Jusqu'à effacement |
| Vérifications demandées par grille | Limiter leur nombre | 90 jours après la dernière demande |
| Lettres saisies et cases validées par grille, indexées par identifiant de session, dans `localStorage` | Reprendre une grille en cours et afficher votre progression dans « Anciennes grilles » | Jusqu'à effacement |
| Mémoire courte des libellés déjà affichés (mot et libellé proposé) | Éviter de reproposer le même libellé pour le même mot d'une grille à la suivante | Jusqu'à effacement |
| Parties à plusieurs (joueurs, pseudonymes, lettres saisies, mots trouvés ; dans une course, avancée, rang et temps), stockées côté serveur | Synchroniser la grille en temps réel et reprendre après rechargement | Sans activité : 24 heures avant le début ; 30 jours en cours, 7 jours sans propriétaire ; 7 jours une fois finie, ou tant qu'un compte y a sa place |
| Groupe d'amis : son nom, et pour chaque membre son pseudonyme, son compte ou l'identifiant de son navigateur, la date de son arrivée et celle de sa dernière visite, qui n'est jamais montrée | Montrer aux membres qui a fini la mini du jour ; effacer les membres partis depuis longtemps | Jusqu'à ce que le membre quitte le groupe, en soit retiré ou supprime son compte, et au plus tard 12 mois après sa dernière visite. Le groupe disparaît avec son dernier membre |
| Mini du jour finie par un membre d'un groupe : le jour et, sans aide, le temps, montré à ceux qui ont fini la même. Jamais les lettres ni l'heure | Montrer aux membres qui l'a finie | Jusqu'à la fin du lendemain (heure UTC) |
| Mémoire du groupe : nombre total de minis finies, nombre de jours d'affilée où au moins un membre en a fini une, dernier de ces jours, durée de la série d'avant quand un seul jour manque entre les deux, sans dire qui | Montrer ce que le groupe a fait ensemble | Tant que le groupe existe |
| Lettres saisies par grille, si vous êtes connecté | Retrouver vos grilles sur un autre appareil | Tant que le compte existe |
| Grille faite avec vos propres mots : mots, définitions, pseudonyme au moment de la création, et le nom que vous lui donnez, s'il y en a un | Fabriquer la grille et la montrer à ceux qui ont son lien. Ces textes ne servent pas à d'autres grilles et ne sont lus que si la grille est signalée ou fait l'objet d'une plainte | Jusqu'à ce que vous la supprimiez : les textes sont effacés tout de suite. Si nous la retirons, plus personne ne l'ouvre, et ses textes sont gardés 30 jours au cas où ce serait une erreur, puis effacés. Une ligne sans texte (identifiants, taille, dates) reste tant que le compte existe. Les lettres déjà posées par ceux qui ont joué restent dans leur progression |
| Signalements d'une telle grille : la raison choisie, leur nombre et la date du dernier, jamais qui signale | Retirer une grille offensante ou qui vise quelqu'un | Jusqu'à ce que nous les classions, ou jusqu'à l'effacement de la grille |
| Signalement d'une définition : mot, définition, raison, note facultative, compte si vous êtes connecté | Améliorer les grilles, éviter les doublons | La note jusqu'au traitement ; le reste un an après |
| Journaux et mesures techniques : erreurs, temps de chargement ; peuvent contenir l'identifiant du compte, l'adresse IP et le type de navigateur | Réparer les pannes, limiter les abus | 7 jours |
| Mots et définitions d'une grille en cours d'écriture (`wordsparrow.authored.draft`) dans `localStorage` | Ne pas les perdre si vous fermez la page | Jusqu'à la création de la grille, à la suppression du compte ou à leur effacement |
| Mesures d'audience anonymisées (Matomo auto-hébergé) | Comprendre l'usage du service pour l'améliorer | 13 mois (recommandation CNIL) |
| Jours où une grille a été commencée (`wordsparrow.audience.days`) dans `localStorage` : des dates seulement, sans identifiant ni grille. Seul leur nombre (1, 2, 3, 4 ou plus) est envoyé à la mesure d'audience | Savoir si les joueurs reviennent | 14 jours ; les dates plus anciennes partent à l'ouverture suivante du site |
| Endroit où un lien a été partagé, lu une fois dans l'adresse (`de=`) ou déduit d'un lien d'invitation ; le même pour tous ceux qui suivent ce lien | Compter à part, sans visiteur, les arrivées, les grilles commencées et terminées par endroit | Rien sur votre appareil. Dans Matomo : 13 mois |
| Refus de la mesure d'audience (`wordsparrow.audience`) dans `localStorage`, seulement si vous l'avez coupée | Respecter votre choix | Jusqu'à ce que vous la rétablissiez ou vidiez le stockage du navigateur |
| Adresse e-mail du compte, seulement si vous vous connectez | Retrouver votre compte, envoyer le code de connexion par e-mail, et facturer un abonnement si vous en prenez un | Dans le compte, tant qu'il existe |
| Adresse e-mail d'une demande de code de connexion | Vérifier le code et limiter le nombre d'envois | 31 jours ; l'adresse en est retirée tout de suite si vous supprimez votre compte |
| Commande d'un abonnement et adresse e-mail qui y est jointe, à partir du passage au paiement | Facturation, confirmation du contrat, reçus, avis avant reconduction, confirmation de résiliation | Dix ans si vous vous êtes abonné, même après la suppression du compte : facture sur demande, litige ou contrôle, rien d'autre. Une commande jamais payée est effacée en entier 30 jours après la dernière, dès que Mollie confirme que rien n'a été payé |

La même mémoire courte est tenue de façon **globale** pour la grille du jour (un seau partagé, sans identifiant individuel) afin que les libellés varient d'un jour sur l'autre.

## Compte joueur et connexion

**Compte joueur.** Si vous vous connectez, via Google ou avec un code reçu
par e-mail, nous créons un compte joueur avec : un identifiant interne (UUID,
sans lien avec votre compte Google) ; votre adresse e-mail ; un pseudonyme modifiable (par défaut : un nom d'animal aléatoire
repris de votre session anonyme) ; la date de création et de dernière
connexion. Nous ne stockons **pas** votre nom, votre photo de profil ou toute
autre donnée de votre compte Google. Le périmètre OAuth utilisé est
`openid email`.

**Adresse e-mail.** Elle sert à retrouver votre compte et, si vous vous
connectez par e-mail, à vous envoyer un code. Si vous prenez un abonnement,
elle sert aussi à la facturation et aux messages que la loi impose. Elle n'est
jamais utilisée à des fins commerciales ni de prospection.

**Sessions.** Un cookie `__Secure-ws_session` (HttpOnly, Secure, durée
7 jours) contient un identifiant de session opaque (un jeton aléatoire, sans
donnée personnelle à l'intérieur). Il est révoqué à la déconnexion et
supprimé lors de la suppression du compte.

Pendant la connexion par e-mail, un second cookie, `__Secure-ws_otp_chal`, dure
dix minutes.

**Sous-traitants.** Lors de la connexion, Google reçoit votre choix
d'autorisation et nous donne votre adresse e-mail, avec un identifiant de compte
que nous gardons pour vous reconnaître. Brevo reçoit votre adresse pour envoyer nos e-mails, et Mollie
la reçoit si vous vous abonnez.

**Droit à l'effacement.** Le bouton « Effacer mes données » de la page
`/confidentialite` supprime immédiatement vos données d'identité,
puis vos lettres et le texte des grilles faites avec vos mots.
L'identifiant du compte reste une heure dans le jeu à plusieurs, qui refuse son
retour, et sept jours dans les messages entre nos serveurs (trente si l'un d'eux
n'a pas pu être traité).
Si vous vous êtes abonné, les données de facturation sont gardées dix ans (voir
le tableau ci-dessus).

**Sauvegardes.** Une donnée effacée peut rester dans nos sauvegardes
pendant environ un mois, puis elle en disparaît.

### Ce que nous **ne** collectons **pas**

- Pas de compte obligatoire, aucun mot de passe, aucune adresse e-mail tant
  que vous ne vous connectez pas — la connexion est facultative et crée un
  compte joueur tel que décrit ci-dessus.
- Aucun cookie de tracking publicitaire.
- Aucune adresse IP dans nos bases de données (Matomo l'anonymise au niveau
  des deux derniers octets avant tout stockage). Elle peut figurer sept jours
  dans nos journaux techniques, et sert à limiter les demandes trop nombreuses.
- Aucun partage avec des régies publicitaires ou des courtiers en données.

## Base légale

**Intérêt légitime** (RGPD article 6.1.f) : faire fonctionner un service
ludique gratuit, réparer les pannes, limiter les abus, améliorer les définitions
signalées et mesurer son audience de façon anonymisée. La mesure
d'audience est exemptée de consentement par la CNIL (délibération 2020-091)
parce que sa configuration respecte les conditions de l'exemption :

- adresse IP anonymisée,
- absence de recoupement avec d'autres traitements,
- pas de transmission à des tiers,
- pas de profilage individuel.

Le comptage des endroits où un lien a été partagé s'en écarte : la CNIL ne
range pas la mesure des provenances dans cette exemption. Il est donc tenu à
part, sans identifiant ni stockage, et le raisonnement est public dans
l'ADR-0131. L'interrupteur « Mesure d'audience » le coupe aussi.

**Exécution du contrat** (RGPD article 6.1.b) : le compte joueur, la progression,
les parties à plusieurs, les groupes d'amis, les grilles que vous créez et
l'abonnement.

**Obligation légale** (RGPD article 6.1.c) : la facturation et les messages que
la loi impose pendant un abonnement.

## Cookies

Pour les utilisateurs anonymes, WordSparrow n'utilise **pas** de cookies. Le
service stocke un identifiant de session anonyme dans le `localStorage` de
votre navigateur (technologie distincte des cookies). La mesure d'audience
Matomo fonctionne en mode sans cookie. Si vous vous connectez, le
cookie `__Secure-ws_session` (HttpOnly, Secure, durée 7 jours) est posé —
voir la section « Compte joueur et connexion » ci-dessus.

## Vos droits

Vous disposez des droits prévus par le RGPD :

- **Droits d'accès, de rectification, de limitation et de portabilité**
  (articles 15, 16, 18 et 20) : écrivez à l'adresse ci-dessus.
- **Droit à l'effacement** (article 17) : le bouton « Effacer mes données » de
  la page `/confidentialite` supprime votre compte. Une partie à plusieurs que
  vous possédiez et où personne d'autre ne joue est supprimée. Les autres
  continuent : vos lettres restent, sans votre nom ; dans une course, votre grille
  est effacée ; une partie qui était à vous
  reste sans propriétaire jusqu'à ce qu'un des joueurs la reprenne. Sans compte,
  videz les données du site dans votre navigateur ; vos parties s'effacent dans
  les délais du tableau. Quittez d'abord vos groupes : ensuite, nous ne pouvons
  plus savoir quelle place était la vôtre. Les visites Matomo, anonymes, ne sont pas supprimées
  avant leurs 13 mois.
- **Droit d'opposition** : l'interrupteur « Mesure d'audience » de la page
  `/confidentialite` coupe la mesure sur cet appareil et efface les jours
  gardés pour elle, avec ou sans compte. Le signal `Do Not
  Track` de votre navigateur la coupe aussi.
- **Après votre mort** (loi Informatique et Libertés, article 85) : vous pouvez
  nous dire ce que deviennent vos données.
- **Droit de réclamation** : vous pouvez saisir la CNIL (cnil.fr) si
  vous estimez que vos données ne sont pas traitées correctement.

## Sous-traitants

WordSparrow s'appuie sur les sous-traitants suivants. La liste à jour est
maintenue dans
[`docs/privacy/sub-processors.md`](./sub-processors.md).

- **Hetzner Online GmbH** (Allemagne) — hébergement du cluster
  Kubernetes et de la base de données.
- **Cloudflare, Inc.** (États-Unis) — DNS, pages du site, et passage des
  échanges avec nos serveurs pour les grilles et les comptes. Cloudflare voit
  votre adresse IP, nous la transmet, et voit le contenu de ces échanges, dont
  votre adresse e-mail quand vous vous connectez. Les parties à plusieurs n'y
  passent pas. Fait aussi suivre les messages envoyés à `contact@wordsparrow.io`.
- **Google LLC** (États-Unis) — fournisseur d'identité OAuth. Reçoit
  votre choix d'autorisation lors de la connexion. Héberge aussi la messagerie
  qui reçoit ce que vous nous écrivez, gardé le temps de traiter la demande.
- **Brevo** (France) — envoi des e-mails : code de connexion et messages liés à
  l'abonnement. Reçoit votre adresse e-mail et le contenu du message.
- **Mollie B.V.** (Pays-Bas) — paiement de l'abonnement. Reçoit votre adresse
  e-mail si vous vous abonnez, et garde sa propre fiche client.

Les serveurs sont situés en Allemagne (Hetzner). Pour Cloudflare et Google, des
données peuvent partir aux États-Unis : ces transferts s'appuient sur le cadre de
protection des données UE–États-Unis, et à défaut sur les clauses contractuelles
types.

## Sondage de qualité des définitions

WordSparrow propose un sondage de notation des définitions candidates afin
d'améliorer la qualité du corpus de mots fléchés. Il est réservé aux
mainteneurs ; ce qui suit vaut pour toute note liée à un compte. Vos notes (qualité et
difficulté, de 1 à 5) ainsi que les éventuelles corrections proposées
(texte libre) sont collectées en mode anonyme par défaut. Si vous êtes
connecté·e, le sondage est associé à votre compte joueur pour éviter les
doublons.

### Anonymisation à la suppression du compte

Lorsque vous supprimez votre compte joueur (RGPD article 17), vos notes
sont **conservées mais anonymisées** — elles ne sont pas effacées. Le lien
avec votre identité est rompu : l'identifiant qui les reliait à votre
compte est retiré, les informations techniques associées sont effacées et
la date est réduite au mois. Les notes restent utilisables pour entraîner
le modèle sans qu'il soit possible de les rattacher à vous.

### Corrections proposées

Les corrections de définition que vous proposez (texte libre) sont, par
défaut, **également conservées** à la suppression de votre compte, sous une
forme détachée de votre identité (le lien indiquant que vous en êtes
l'auteur·e est entièrement supprimé). Si vous préférez qu'elles soient effacées,
écrivez-nous avant de supprimer votre compte.

## Modifications

Toute évolution de cette politique passe par une Pull Request publique
sur le dépôt du projet, avec un message de commit décrivant le
changement. Les versions précédentes sont consultables dans l'historique
Git.

---

# Privacy Policy (English)

> Not published. The French version is canonical; any divergence is a bug —
> open an issue.

## In short

WordSparrow (online French crossword puzzles) collects the minimum needed to
run the service. No mandatory accounts (sign-in, with Google or by email, is
optional), no
advertising cookies, no sharing with advertisers. You can delete your account at
any time from the `/confidentialite` page.

## Data controller

WordSparrow is published by ISHO IT, the data controller, contact: `contact@wordsparrow.io`.

## Data we process

| Data | Purpose | Retention |
|---|---|---|
| Session id (UUID v7) in `localStorage` | Identify your session, hold your seat in games together | Until erased |
| Random session key in `localStorage`; the server only keeps a fingerprint of it (SHA-256) | Check that a request made for your session comes from your browser (multiplayer games, groups of friends) | Key: until erased. Fingerprint: until erased, or at most 30 days after your last game, and while you are in a group |
| Pseudonym | Multiplayer display | Until erased |
| Checks asked per puzzle | Limit their number | 90 days from the last request |
| Letters entered and validated cells per puzzle, keyed by session id, in `localStorage` | Resume an in-progress puzzle and show progress on "Past puzzles" | Until erased |
| Short-term memory of clue labels already shown (word and clue text) | Avoid repeating the same clue for the same word across consecutive grids | Until erased |
| Games together (players, names, letters, words found; in a race, progress, rank and time), stored server-side | Real-time grid sync and resume after reload | Without activity: 24 hours before the start; 30 days under way, 7 days without an owner; 7 days once finished, or for as long as an account has a seat in it |
| Group of friends: its name and, for each member, their display name, their account or browser id, the date they joined and the date of their last visit, which is never shown | Show members who has finished the mini of the day; forget members long gone | Until the member leaves, is removed or deletes their account, and at most 12 months after their last visit. The group goes with its last member |
| Mini of the day finished by a member of a group: the day and, without help, the time, shown to those who finished the same one. Never the letters nor the hour | Show members who finished it | Until the end of the next day (UTC) |
| Memory of the group: how many minis were finished, how many days in a row at least one member finished one, the last of these days, how long the run before was when a single day is missing between the two, without saying who | Show what the group did together | For as long as the group exists |
| Letters written per puzzle, if you are signed in | Find your grids on another device | For as long as the account exists |
| Grid made from your own words: words, clues, your display name at that time, and the name you give it, if any | Build the grid and show it to those who have its link. These texts are not used in other grids, and are read only if the grid is reported or complained about | Until you delete it: the texts are erased at once. If we remove it, nobody can open it any more, and its texts are kept for 30 days in case it was a mistake, then erased. A line without any text (ids, size, dates) stays for as long as the account exists. Letters already written by those who played stay in their own progress |
| Reports on such a grid: the reason chosen, how many and the date of the last one, never who reported | Remove a grid that is offensive or targets someone | Until we dismiss them, or until the grid is erased |
| Report on a clue: word, clue, reason, optional note, account if you are signed in | Improve the grids, avoid duplicates | The note until it is handled; the rest one year later |
| Technical logs and measurements: errors, loading times; they may hold the account id, the IP address and the browser type | Repair failures, limit abuse | 7 days |
| Words and clues of a grid being written (`wordsparrow.authored.draft`) in `localStorage` | Not lose them if you close the page | Until the grid is made, the account is deleted, or you erase them |
| Anonymized audience metrics (self-hosted Matomo) | Understand usage to improve the service | 13 months (CNIL guidance) |
| Days a grid was started (`wordsparrow.audience.days`) in `localStorage`: dates only, no identifier, no grid. Only their number (1, 2, 3, 4 or more) is sent to the audience measurement | Know whether players come back | 14 days; older dates go the next time the site is opened |
| Place where a link was shared, read once from the address (`de=`) or inferred from an invitation link; the same for everyone who follows that link | Count apart, without a visitor, the arrivals and the grids started and finished per place | Nothing on your device. In Matomo: 13 months |
| Objection to the audience measurement (`wordsparrow.audience`) in `localStorage`, only if you turned it off | Respect your choice | Until you turn it back on or clear the browser storage |
| Account email address, only if you sign in | Find your account again, send the email sign-in code, and bill a subscription if you take one | In the account, for as long as it exists |
| Email address of a sign-in code request | Check the code and limit the number of emails sent | 31 days; the address is removed at once if you delete your account |
| Subscription order and the email address attached to it, from the payment step on | Billing, contract confirmation, receipts, notice before renewal, confirmation of cancellation | Ten years if you subscribed, even after the account is deleted: invoice on request, dispute or inspection, nothing else. An order never paid is deleted whole 30 days after the last one, once Mollie confirms that nothing was paid |

The same short-term memory is also kept **globally** for the daily puzzle (one shared bucket, no individual identifier) so that clue labels vary day over day.

## Player account and sign-in

**Player account.** When you sign in, with Google or with a code sent by email,
we create a player account with: an internal identifier (UUID, unrelated to
your Google account ID); your email address; an editable display name (defaulting to a random animal name carried over from
your anonymous session); creation and last-seen timestamps. We do **not**
store your name, profile picture, or any other Google account data. The OAuth
scope is `openid email`.

**Email address.** It is used to find your account again and, if you sign in by
email, to send you a code. If you take a subscription, it is also used for
billing and for the messages required by law. It is never used for marketing.

**Sessions.** A `__Secure-ws_session` cookie (HttpOnly, Secure, 7-day
lifetime) holds an opaque session ID (a random token with no personal data
inside). It is revoked on sign-out and deleted when the account is deleted.

During sign-in by email, a second cookie, `__Secure-ws_otp_chal`, lasts ten
minutes.

**Sub-processors.** During sign-in Google receives your authorisation
choice, and gives us your email address with an account identifier that we keep
to recognise you. Brevo receives your address to send our emails, and Mollie receives it
if you subscribe.

**Right to erasure.** The "Effacer mes données" button of the `/confidentialite`
page immediately deletes your identity data, then
your letters and the text of the grids made from your words. The account id stays
one hour in the multiplayer game, which refuses its return, and seven days in the
messages between our servers (thirty if one could not be handled). If you subscribed, the billing
records are kept ten years (see the table above).

**Backups.** Erased data may stay in our backups for about a month,
then disappears from them.

### What we do **not** collect

- No mandatory accounts, no passwords, no email address unless you sign in —
  sign-in is optional and creates a player account as described above.
- No advertising or tracking cookies.
- No IP address in our databases (Matomo anonymizes the last two octets before
  any storage). It may stay seven days in our technical logs, and serves to limit
  excessive requests.
- No sharing with ad networks or data brokers.

## Lawful basis

**Legitimate interest** (GDPR Article 6.1.f): running a free crossword
service, repairing failures, limiting abuse, improving the reported clues and
measuring its audience anonymously. Audience measurement is
exempt from consent under the French CNIL deliberation 2020-091 because the
configuration meets the exemption conditions (anonymized IP, no cross-site
profiling, no third-party sharing, no individual profiling).

Counting the places where a link was shared departs from it: the CNIL does not
put the measure of origins inside that exemption. It is therefore kept apart,
without identifier or storage, and the reasoning is public in ADR-0131. The
"Mesure d'audience" switch stops it too.

**Performance of the contract** (GDPR Article 6.1.b): the player account, the
progress, the games together, the groups of friends, the grids you make and the subscription.

**Legal obligation** (GDPR Article 6.1.c): invoicing, and the messages required
by law during a subscription.

## Cookies

For anonymous users, WordSparrow does **not** set cookies. The service
stores an anonymous session identifier in your browser's `localStorage` (a
technology distinct from cookies). Matomo audience measurement runs in
cookieless mode. If you sign in, the `__Secure-ws_session`
cookie (HttpOnly, Secure, 7-day lifetime) is set — see the "Player account
and sign-in" section above.

## Your rights

GDPR rights:

- **Access, rectification, restriction and portability** (Articles 15, 16, 18,
  20): write to the address above.
- **Erasure** (Article 17): the "Effacer mes données" button of the
  `/confidentialite` page deletes your account. A game together that you owned and
  where nobody else plays is deleted. The others go on: your letters stay, without
  your name; in a race, your grid is deleted; a game you owned stays without an owner until one of the players
  takes it over. Without an account, clear the site's data in your browser; your
  games end with the periods of the table. Leave your groups first: afterwards we can
  no longer tell which place was yours. Matomo visits, anonymous, are not
  deleted before their 13 months.
- **Opt-out**: the "Mesure d'audience" switch on the `/confidentialite` page
  stops the measurement on this device and erases the days kept for it, with
  or without an account. Your browser's `Do Not Track` signal
  stops it too.
- **After your death** (French data protection act, Article 85): you may tell us
  what becomes of your data.
- **Complaints**: you may file a complaint with the CNIL (cnil.fr) if
  you believe your data is mishandled.

## Sub-processors

See [`docs/privacy/sub-processors.md`](./sub-processors.md) for the
authoritative list.

- **Hetzner Online GmbH** (Germany) — Kubernetes cluster and database
  hosting.
- **Cloudflare, Inc.** (USA) — DNS, pages of the site, and proxy for the grid
  and account requests. Cloudflare sees your IP address, passes it on to us, and
  sees the content of these requests, including your email address when you sign
  in. Games together do not go through it. It also forwards the messages sent to
  `contact@wordsparrow.io`.
- **Google LLC** (USA) — OAuth identity provider. Receives your
  authorisation choice at sign-in. It also hosts the mailbox that receives what
  you write to us, kept for as long as the request takes to handle.
- **Brevo** (France) — email delivery: sign-in code and subscription messages.
  Receives your email address and the content of the message.
- **Mollie B.V.** (Netherlands) — subscription payments. Receives your email
  address if you subscribe, and keeps its own customer record.

Servers are in Germany (Hetzner). For Cloudflare and Google, data may go to the
United States, under the EU-US Data Privacy Framework and, failing that, the
Standard Contractual Clauses.

## Definition quality survey

WordSparrow offers a survey to rate candidate definitions, in order to
improve the quality of the crossword corpus. It is reserved to maintainers; what
follows holds for any rating linked to an account. Your ratings (quality and
difficulty, from 1 to 5) and any suggested corrections (free text) are
collected anonymously by default. If you are signed in, the survey is
linked to your player account to avoid duplicates.

### Anonymisation when you delete your account

When you delete your player account (GDPR Article 17), your ratings are
**kept but anonymised** — they are not erased. The link to your identity is
broken: the identifier that tied them to your account is removed, the
associated technical information is cleared, and the date is reduced to the
month. The ratings remain usable to train the model without any way to
trace them back to you.

### Suggested corrections

The definition corrections you suggest (free text) are, by default, **also
kept** when you delete your account, in a form detached from your identity
(the record showing that you are the author is entirely removed). If you would
prefer them to be erased, write to us before deleting your account.

## Changes

Every change to this policy goes through a public Pull Request on the
project repository, with a descriptive commit message. Previous versions
are visible in the Git history.
