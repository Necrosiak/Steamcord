# Steamcord: Fonctionnalités

[← Retour au README](README.fr.md) · La [version anglaise](FEATURES.md) est la plus à jour.

## Comment ça marche

Steamcord lance **[Vesktop](https://github.com/Vencord/Vesktop)** — un vrai client Discord natif — invisible en arrière-plan, et le pilote via le Chrome DevTools Protocol. Le plugin y injecte un petit client et expose tout dans le **menu d'accès rapide** de Steam.

Le passage au natif règle les problèmes difficiles de l'ancienne approche par navigateur caché : **ton micro et l'audio vocal fonctionnent nativement**, exactement comme dans l'app Discord de bureau — aucun bricolage de capture, aucun contournement d'autoplay. Vesktop est lancé (et installé s'il manque) automatiquement, reste connecté après redémarrage, et n'a jamais besoin de fenêtre en mode Jeu.

## Fonctionnalités

Le vocal, les messages et les conversations sont communs à Linux et Windows. Le routage audio Linux, les overlays en jeu et les raccourcis vocaux manette ont des limites propres à chaque plateforme : voir [Windows](WINDOWS.md#linux-only-features) et les [notes Linux](OS-NOTES.md).

- **Un Discord par compte Steam (multi-sessions)** — Chaque utilisateur Steam de la machine a **son propre profil Discord** : changez de compte Steam et Steamcord bascule de Discord automatiquement en quelques secondes (la première fois affiche le login QR ; ensuite chaque session est mémorisée). Personne ne tombe sur le Discord de quelqu'un d'autre.
- **Connexion par QR code** — Scanne un QR code avec l'app mobile Discord pour te connecter instantanément. Sur ton téléphone : *Discord → Réglages → Scanner le QR Code*, puis vise le code affiché dans le panneau. Aucun mot de passe à taper sur la Deck.
- **Résolution du CAPTCHA, sans mode Bureau** — Discord plante parfois un CAPTCHA sur sa page de connexion ; tant qu'il n'est pas résolu, aucun ticket de connexion n'est émis et le QR code se régénère en boucle. Steamcord le détecte et miroite la page de connexion en mode Jeu pour que tu résolves le défi à la manette : la croix directionnelle déplace le pointeur, A clique.
- **Navigation simple** — Une seule rangée d'onglets : **MP / Serveurs / ⚙️ Paramètres**, plus un onglet **Appel** pendant un appel. Chaque serveur montre ses salons texte et vocaux ensemble, chaque ligne de MP a son bouton d'appel, et un chat ouvert occupe tout le menu.
- **Navigation personnalisable** — Dans Général, ouvre les liens web dans le navigateur par défaut du système et intervertis MP/Serveurs si tu le souhaites. Les deux options sont désactivées par défaut et partagées par le QAM et la vue étendue.
- **Chat vocal** — Rejoins les salons vocaux et entends tout le monde, chaque membre affiché en direct (anneau quand il parle, badges muet/sourd), un curseur de volume par personne (0–200 %) **et un mute local par personne** (coupe quelqu'un juste pour toi, sans qu'il le sache). Micro et audio natifs (Vesktop).
- **Sons Jeu / Discord** — Un curseur dans l'appel équilibre le jeu et Discord dans ton casque, comme le mix du chat de la PlayStation. Seul ce que tu entends change : l'appel et ton Go Live ne bougent pas. Le mix reste inactif en mode Bureau et peut être désactivé dans le panneau d’appel.
- **Préférences de l’overlay vocal** — Conserve ton choix pour le prochain appel, place l’overlay au milieu à gauche ou à droite et affiche tes indicateurs micro/casque/partage.
- **Titres GeForce NOW expérimentaux** — Détection depuis une fenêtre lisible du client natif ; voir les [conditions et limites des tests](GEFORCE-NOW.md).
- **Messages privés (MP & groupes)** — Parcours tes conversations et lance/rejoins des appels vocaux avec tes amis directement depuis le menu d'accès rapide. Les appels actifs sont mis en évidence.
- **Explorateur vocal des serveurs** — Vois quels salons vocaux ont du monde (avec les avatars) avant de rejoindre.
- **Chat texte — serveurs *et* MP** — Lis et réponds à un salon de serveur **ou à une conversation privée** depuis le QAM (champ pleine largeur, le clavier Steam s'ouvre tout seul). **Les images jointes s'affichent en miniatures** (chargées seulement quand le salon est ouvert) et **les liens s'ouvrent dans le navigateur du mode Jeu**. Défilement auto vers le dernier message.
- **Statut Discord sur ton nom** — Ton **pseudo cliquable** en haut affiche ton statut actuel ; appuie dessus pour le changer. Une synchro auto optionnelle fait **suivre ton statut Steam** par Discord en arrière-plan ; choisir un statut à la main repasse en manuel.
- **Choix des périphériques audio** — Depuis les Réglages, choisis le périphérique de **sortie (son Discord)** et d'**entrée (micro)** — *Auto (défaut système)* ou un périphérique précis, p. ex. envoyer le son Discord vers ton **casque uniquement** pendant que le jeu reste sur le HDMI. Un bouton **Recharger les périphériques audio** fait relire les périphériques au système et à Discord — pour un micro qui n'est pas capté en mode Jeu.
- **Muet / Sourdine / Déconnexion** — Contrôles vocaux en un appui depuis le QAM.
- **Partage d'écran** — Partage ton écran entier dans un salon vocal (Go Live), nativement en Bureau, Big Picture et Mode Jeu. En mode Jeu, Steamcord fournit un petit portail ScreenCast (`portal_shim.py`) qui donne à Chromium le nœud PipeWire de gamescope utilisé par l'enregistrement Steam. Le son du jeu passe par un pont isolé : les voix Discord ne repartent jamais dans le stream. Aucun module noyau ni écriture dans le rootfs. Le relais WebRTC GStreamer et le bouton caméra virtuelle **« Partager l'écran (mode jeu) »** (v4l2loopback) restent des secours ; le bouton caméra est masqué tant que *Afficher le partage caméra virtuelle* n'est pas activé dans les réglages.
- **Regarder un stream garde l'écran allumé** — tant que tu regardes le Go Live de quelqu'un (dans le panneau, la vue agrandie ou la grille plein écran), l'économiseur d'écran de SteamOS est coupé, puis remis exactement comme il était. Désactivable dans les Réglages ; la mise en veille de l'écran et la veille automatique ne sont jamais touchées.
- **Partage du son du jeu** — Diffuse le son de ton jeu dans le salon vocal **en même temps que ta voix**. Deux jauges de mixage (🎙️ voix / 🎮 jeu) règlent ce que les autres entendent, pendant que toi tu continues d'entendre le jeu normalement — et ça marche même **sans micro physique** (le plugin crée une entrée virtuelle *Micro-Steamcord*).
- **Notifications en jeu** — Les appels MP entrants et les mentions apparaissent en **notifications Steam natives (popup + son)**, en respectant ton statut Discord (silencieuses en invisible / ne pas déranger). Un message sonne des deux côtés à la fois (le son de Discord et celui de Steam) : les réglages de notification laissent choisir celui qu'on garde — Discord par défaut.
- **Ouvrir une notification** — Sélectionner un MP ou une mention de serveur ouvre la conversation au bon message. Un appel entrant ouvre la fenêtre Steamcord pour répondre ou refuser ; les deux fenêtres reprennent le style sombre de Steamcord.
- **🕹️ Raccourci manette pour le vocal** — Capture **n'importe quel accord de boutons de ta manette** et assigne-le au **mute (bascule)** ou au **push-to-talk**. Il marche aussi en jeu QAM fermé avec un **Steam Controller (2026)**, la **manette intégrée du Steam Deck** ou une manette classique (Xbox, DualSense, Switch 2, 8BitDo…). À configurer dans l'onglet Config.
- **Envoi de captures** — Envoie une capture d'écran Steam directement dans la conversation ouverte.
- **[Vencord](https://vencord.dev/)** est intégré à Vesktop, donnant accès à son écosystème de plugins.
- **Enregistrer les pièces jointes** — Tout fichier posté dans une conversation peut être enregistré dans votre dossier Téléchargements : images, vidéos, et tout le reste (PDF, archives, journaux) qui n'apparaissait que sous forme d'un compteur. Images et vidéos s'ouvrent en plein écran dans le panneau, plus dans le navigateur Steam.
- **Transférer un message** — Envoyer un message, avec ses images et ses fichiers, vers un autre salon ou une conversation privée sans quitter le jeu. Le nom de l'auteur l'accompagne.
- **Événements programmés** — Voir ce qui arrive sur vos serveurs, ouvrir un événement pour sa bannière, sa description et ses participants, et rejoindre directement le salon vocal d'un événement en cours.
- **🖥️ Vue agrandie (proof of concept)** — Un Discord plein écran, ouvert depuis l'icône à côté de ton pseudo : MP avec l'activité de chaque personne, **amis** (activité, écrire à n'importe qui, appeler, ajouter par pseudo, demandes), **serveurs** qui se déplient en **membres par rôle**, événements, salons texte et salons vocaux avec leur **chat du salon**, tous les événements au même endroit, l'appel en cours et les réglages. Les chats s'ouvrent dans la vue ; **L1 / R1** reculent et avancent, **B** remonte d'un niveau — il sort d'un chat ou des membres d'un serveur, puis rend la main au panneau d'accès rapide, que la barre latérale propose aussi en bouton. Les réglages du panneau choisissent lequel des deux l'icône Steamcord ouvre. **Y** sur une personne ouvre Profil, Message, Appeler et les actions ami / blocage. Quitter la vue ne coupe jamais un appel. L'assombrissement du fond derrière la vue se règle dans les réglages, jusqu'à le masquer complètement. *Encore un proof of concept — des bugs sont attendus, les retours sont bienvenus.*
- **Mode streamer** — Pendant un live (Go Live Discord, ou stream ou enregistrement [BoneCast](https://github.com/Necrosiak/BoneCast)), les notifications sont retenues pour ne pas apparaître dans la vidéo, puis affichées après. *Toujours actif* couvre OBS et les autres logiciels de stream.
- **Nom affiché** — Le panneau affiche ton nom d'affichage Discord au lieu de ton identifiant, et tu peux le changer depuis les Réglages.
- 🐧 **Compatibilité** — nous faisons le nécessaire pour prendre en charge tous les OS capables de faire tourner Steam en mode jeu / Big Picture (Linux et Windows, selon les fonctionnalités) : détection portable, dépendances Python embarquées, aucune supposition propre à une distribution. Notes par distribution : [OS-NOTES.md](OS-NOTES.md).

## Conversations récentes et favorites

1. **QAM :** appuie sur l'enveloppe à côté de ton nom.
2. **Vue étendue** : choisis **Conversations** dans la barre latérale.
3. Passe de **Récentes** à **Favorites**. Sélectionne une ligne pour ouvrir le chat et utilise son étoile pour ajouter ou retirer un favori.

Les récents mémorisent les conversations que tu ouvres et celles où tu envoies un message avec succès dans Steamcord. La liste des MP reste distincte : elle suit le dernier message envoyé/reçu. Les favoris apparaissent en premier dans les récents et les épingles MP existantes sont réutilisées. Le nom du serveur figure sous celui du salon.

L’historique est limité et enregistré localement par compte Discord. Il conserve des identifiants de salons, pas le contenu des messages, et ne se synchronise pas entre appareils. Les salons devenus inaccessibles sont masqués. Pour remplir les favoris, utilise une étoile ; pour remplir les récents, ouvre une conversation.

Le QAM et la vue étendue partagent ces listes et ces actions. L’option permettant d’intervertir MP et Serveurs conserve sa valeur et son comportement par défaut.

## 📸 Captures d'écran

<p align="center">
  <img src="img/steamcord-qam-servers.jpg" width="49%" alt="Panneau Steamcord dans le menu d'accès rapide, liste des serveurs"/>
  <img src="img/steamcord-qam-call.jpg" width="49%" alt="Panneau Steamcord pendant un appel vocal"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-friends.jpg" width="49%" alt="Vue agrandie, amis en ligne avec leur activité"/>
  <img src="img/steamcord-expanded-servers.jpg" width="49%" alt="Vue agrandie, liste des serveurs"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-chat.jpg" width="49%" alt="Vue agrandie, chat ouvert dans la vue"/>
  <img src="img/steamcord-expanded-call.jpg" width="49%" alt="Vue agrandie, appel en cours"/>
</p>
