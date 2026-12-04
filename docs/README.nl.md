# Steamcord

**Discord in de Steam-spelmodus** — een [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader)-plugin voor Steam Deck / Steam Machine / Bazzite / SteamOS en Windows (Big Picture).

Spraakchat, privéberichten en schermdeling vanuit het snelmenu, zonder de spelmodus te verlaten en zonder tweede apparaat.

🌍 **Talen:** [English](../README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Português](README.pt.md) · **Nederlands** · [Polski](README.pl.md) · [Русский](README.ru.md)

> **Steamcord is een onafhankelijk project.** Het werd oorspronkelijk geïnspireerd door
> [Deckcord](https://github.com/marios8543/Deckcord) (zie Met dank aan), maar de code is
> grotendeels herschreven en volgt nu zijn eigen richting — het is niet verbonden met of
> goedgekeurd door dat project.
>
> De interface is beschikbaar in 9 talen en volgt de Steam-taal. Nieuwe labels kunnen tijdelijk in het Engels verschijnen.

## Nieuw

- **[1.49.0](https://github.com/Necrosiak/Steamcord/releases/tag/v1.49.0) — Conversations**: recente en favoriete privégesprekken, groepen en serverkanalen in het QAM en de uitgebreide weergave.
- **Discord-status**: wijzigingen vernieuwen de datum en wissen een eerdere vervaltijd. De interface wacht op bevestiging van de client en meldt fouten.
- **Meldingsavatars**: bij ontbrekende of kapotte afbeeldingen blijft de standaardavatar staan, ook bij Clyde.
- Dezelfde ZIP voor Linux en Windows. Zie [Windows](WINDOWS.md), [Linux](OS-NOTES.md) en het [wijzigingsoverzicht](../CHANGELOG.md).

Windows-ondersteuning bouwt voort op het werk van [@SilvertongueRED](https://github.com/SilvertongueRED).

---

## Hoe het werkt

Steamcord start **[Vesktop](https://github.com/Vencord/Vesktop)** — een echte, native Discord-client — onzichtbaar op de achtergrond, en stuurt het aan via het Chrome DevTools Protocol. De plugin injecteert er een kleine client in en toont alles in het **snelmenu** van Steam.

Overstappen op native lost de moeilijke problemen van de oude verborgen-browseraanpak op: **je microfoon en de spraakaudio werken native**, precies zoals in de Discord-desktopapp — geen capture-trucs, geen autoplay-omwegen. Vesktop wordt automatisch gestart (en geïnstalleerd indien afwezig), blijft ingelogd na een herstart en heeft in de spelmodus nooit een bureaubladvenster nodig.

---

## Functies

Spraak, berichten en gesprekken worden gedeeld tussen Linux en Windows. Linux-audiorouting, in-game-overlays en controllersneltoetsen voor spraak hebben platformspecifieke vereisten: zie [Windows](WINDOWS.md#linux-only-features) en [Linux](OS-NOTES.md).

- **Eén Discord per Steam-account (multi-sessie)** — Elke Steam-gebruiker op de machine krijgt **zijn eigen Discord-profiel**: wissel van Steam-account en Steamcord wisselt binnen enkele seconden automatisch van Discord (de eerste keer verschijnt de QR-login; daarna wordt elke sessie onthouden). Niemand belandt in andermans Discord.
- **Aanmelden met QR-code** — Scan een QR-code met de Discord-app op je telefoon om direct in te loggen. Op je telefoon: *Discord → Instellingen → QR-code scannen*, richt dan op de code in het paneel. Geen wachtwoord typen op de Deck.
- **CAPTCHA oplossen, zonder Bureaubladmodus** — Discord zet soms een CAPTCHA op zijn aanmeldpagina; zolang die niet is opgelost geeft het geen aanmeldticket uit en blijft de QR-code zich eindeloos vernieuwen. Steamcord detecteert dat en spiegelt de aanmeldpagina in Spelmodus zodat je de uitdaging met de controller kunt oplossen: het D-pad verplaatst de aanwijzer, A klikt.
- **Uniforme navigatie** — Tabbladen **Spraak / Tekst / ⚙️ Instellingen** bovenaan, met daaronder een gedeelde **Servers / DM's**-schakelaar: dezelfde bronkeuze geldt voor spraak en tekst.
- **Spraakchat** — Word lid van spraakkanalen en hoor iedereen, met elk lid live weergegeven (sprekring, mute/doof-badges), een volumeschuif per persoon (0–200 %) **en een lokale mute per persoon** (demp iemand alleen voor jou, zonder dat diegene het weet). Microfoon en audio zijn native (Vesktop).
- **Geluid Spel / Discord** — Een schuifregelaar in het gesprek verdeelt spel en Discord in je headset, zoals de chatmix van PlayStation. Alleen wat jij hoort verandert: het gesprek en je Go Live blijven gelijk.
- **Privéberichten (DM's & groeps-DM's)** — Blader door je gesprekken en start/neem deel aan spraakoproepen met vrienden rechtstreeks vanuit het snelmenu. Actieve oproepen worden gemarkeerd.
- **Spraakbrowser voor servers** — Zie in welke spraakkanalen mensen zitten (met avatars) voordat je deelneemt.
- **Tekstchat — servers *en* DM's** — Lees en beantwoord een serverkanaal **of een privégesprek** vanuit het QAM (invoerveld op volle breedte, het Steam-toetsenbord opent vanzelf). **Bijgevoegde afbeeldingen verschijnen als miniaturen** (alleen geladen zolang het kanaal open is) en **links openen in de browser van de spelmodus**. Scrolt automatisch naar het nieuwste bericht.
- **Discord-status op je naam** — Je **klikbare gebruikersnaam** bovenaan toont je huidige status; tik erop om hem te wijzigen. Een optionele automatische synchronisatie laat Discord je **Steam-status volgen** op de achtergrond; een status met de hand kiezen schakelt terug naar handmatig.
- **Audioapparaten kiezen** — Kies in de Instellingen het **uitvoerapparaat (Discord-geluid)** en het **invoerapparaat (microfoon)** — *Auto (systeemstandaard)* of een specifiek apparaat, bv. Discord-geluid alleen naar je **headset** terwijl het spel op HDMI blijft. Een knop **Audioapparaten herladen** laat systeem en Discord de apparaten opnieuw inlezen — voor een microfoon die in de Gamemodus niet wordt opgepikt.
- **Mute / Doof / Verbinding verbreken** — Spraakbediening met één tik vanuit het QAM.
- **Scherm delen** — Deel je hele scherm in een spraakkanaal (Go Live), native in Desktop, Big Picture en Spelmodus. In Spelmodus levert Steamcord een klein ScreenCast-portaal (`portal_shim.py`) dat Chromium de gamescope-PipeWire-node geeft die Steam Game Recording gebruikt. Spelgeluid loopt via een geïsoleerde brug, zodat Discord-gespreksgeluid nooit terug de stream in gaat. Geen kernelmodule of rootfs-schrijfactie nodig. De GStreamer-WebRTC-relay en de virtuele-cameraknop **„Scherm delen (spelmodus)"** (v4l2loopback) blijven beschikbaar als fallback; de cameraknop is verborgen tenzij *Delen via virtuele camera tonen* in Instellingen aanstaat.
- **Kijken houdt het scherm wakker** — zolang je iemands Go Live kijkt (in het paneel, de uitgeklapte weergave of het volledige raster), wordt de schermbeveiliging van SteamOS uitgeschakeld en daarna precies zo teruggezet. Uit te schakelen in de instellingen; schermdimmen en automatische slaapstand blijven altijd ongemoeid.
- **Spelgeluid delen** — Stuur het geluid van je spel **samen met je stem** het spraakkanaal in. Twee mixschuiven (🎙️ stem / 🎮 spel) bepalen wat de anderen horen, terwijl jij het spel gewoon blijft horen — en het werkt zelfs **zonder fysieke microfoon** (de plugin maakt een virtuele ingang *Steamcord Mic*).
- **Meldingen in het spel** — Inkomende DM-oproepen en pings verschijnen als **native Steam-meldingen (popup + geluid)**, met respect voor je Discord-status (gedempt bij onzichtbaar / niet storen). Een bericht klinkt aan beide kanten tegelijk (het geluid van Discord en dat van Steam); in de meldingsinstellingen kies je welke je houdt — standaard Discord.
- **Meldingen openen** — Een DM of serververmelding opent het gesprek bij het juiste bericht. Een inkomende oproep opent het Steamcord-venster om op te nemen of te weigeren; beide vensters gebruiken de donkere Steamcord-stijl.
- **🕹️ Controller-sneltoets voor spraak** — Leg **elke knoppencombinatie van je controller** vast en koppel die aan **dempen (schakelaar)** of **push-to-talk**. Het werkt ook in-game met het QAM gesloten, met een **Steam Controller (2026)**, de **ingebouwde controller van de Steam Deck** of een gewone gamepad (Xbox, DualSense, Switch 2, 8BitDo…). In te stellen op het tabblad Instellingen.
- **Schermafbeeldingen versturen** — Stuur een Steam-schermafbeelding rechtstreeks naar het geopende gesprek.
- **[Vencord](https://vencord.dev/)** is ingebouwd in Vesktop en geeft toegang tot zijn plugin-ecosysteem.
- **Bijlagen opslaan** — Elk bestand dat in een gesprek is geplaatst, kan in uw map Downloads worden opgeslagen: afbeeldingen, video's en al het andere (pdf's, archieven, logboeken) dat voorheen alleen als een aantal verscheen. Afbeeldingen en video's openen schermvullend in het paneel in plaats van in de Steam-browser.
- **Berichten doorsturen** — Een bericht, met de bijbehorende afbeeldingen en bestanden, naar een ander kanaal of privébericht sturen zonder het spel te verlaten. De naam van de auteur gaat mee.
- **Geplande evenementen** — Zien wat eraan komt op uw servers, een evenement openen voor de banner, de beschrijving en de deelnemers, en rechtstreeks deelnemen aan het spraakkanaal van een lopend evenement.
- **🖥️ Uitgebreide weergave (proof of concept)** — Een Discord op volledig scherm, geopend via het pictogram naast je naam: DM's met de activiteit van elke persoon, **vrienden** (activiteit, iedereen berichten, bellen, toevoegen op gebruikersnaam, verzoeken), **servers** die openklappen in **leden per rol**, evenementen, tekst- en spraakkanalen met hun **kanaalchat**, alle evenementen op één plek, het huidige gesprek en de instellingen. Chats openen in de weergave; **L1 / R1** gaan terug en vooruit, **B** gaat één niveau omhoog: uit een chat of de leden van een server, en daarna terug naar het snelmenupaneel, dat de zijbalk ook als knop aanbiedt. In de instellingen van het paneel kies je wat het Steamcord-pictogram opent; **Y** op een persoon opent Profiel, Bericht, Bellen en vriend- en blokkeeracties. De weergave verlaten beëindigt nooit een gesprek. Hoe sterk de achtergrond wordt gedimd, stel je in bij de instellingen — tot hij volledig bedekt is. *Nog een proof of concept — bugs zijn te verwachten, meldingen zijn welkom.*
- **Streamermodus** — Terwijl je live bent (Discord Go Live, of een [BoneCast](https://github.com/Necrosiak/BoneCast)-stream of -opname) worden meldingen tegengehouden zodat ze niet in de video komen, en daarna getoond. *Altijd aan* dekt OBS en andere streamingsoftware.
- **Weergavenaam** — Het paneel toont je Discord-weergavenaam in plaats van je login, en je kunt die wijzigen in de Instellingen.
- 🐧 **Compatibiliteit** — we werken er actief aan om elk OS te ondersteunen dat Steam in gamemodus / Big Picture kan draaien (Linux en Windows, afhankelijk van de functie): portable detectie, meegeleverde Python-afhankelijkheden, geen distributiespecifieke aannames. Notities per distributie: [OS-NOTES.md](OS-NOTES.md).

---

## Recente en favoriete gesprekken

1. **QAM:** Steamcord → teksttabblad → **Conversations**, bij privégesprekken of servers.
2. **Uitgebreide weergave:** **Conversations** in de zijbalk.
3. **Recent** toont recente gesprekken en **Favorites** de favorieten. Selecteer een rij om de chat te openen en gebruik de ster om een favoriet toe te voegen of te verwijderen.

De lijst onthoudt chats die je in Steamcord opent en berichten die je daar met succes verstuurt. Bestaande DM-pins worden hergebruikt; favorieten staan bovenaan. De afzonderlijke DM-lijst blijft gesorteerd op het laatste verzonden/ontvangen bericht. De begrensde geschiedenis is lokaal per Discord-account, bevat kanaal-ID’s in plaats van berichten en synchroniseert niet tussen apparaten. Ontoegankelijke kanalen worden verborgen. Beide weergaven delen de lijsten.

---

## 📸 Screenshots

<p align="center">
  <img src="img/steamcord-qam-servers.jpg" width="49%" alt="Steamcord-paneel in het snelmenu, serverlijst"/>
  <img src="img/steamcord-qam-call.jpg" width="49%" alt="Steamcord-paneel tijdens een spraakgesprek"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-friends.jpg" width="49%" alt="Uitgebreide weergave, online vrienden met hun activiteit"/>
  <img src="img/steamcord-expanded-servers.jpg" width="49%" alt="Uitgebreide weergave, serverlijst"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-chat.jpg" width="49%" alt="Uitgebreide weergave, chat in de weergave"/>
  <img src="img/steamcord-expanded-call.jpg" width="49%" alt="Uitgebreide weergave, huidig gesprek"/>
</p>

## 📺 In de media

[![Gaming On Steam — Steamcord](https://i.ytimg.com/vi/lTR5N7Zerls/hqdefault.jpg)](https://www.youtube.com/watch?v=lTR5N7Zerls)

Video en geschreven gids door **[Gaming On Steam](https://www.youtube.com/@gaming_onsteam)** — [video bekijken](https://www.youtube.com/watch?v=lTR5N7Zerls) · [gids lezen](https://gamingonsteam.com/2026/10/21/steam-deck-guide-steamcord-discord-gaming-mode). Bedankt!

## Installatie

> **Nog niet in de Decky Store.** Handmatige installatie via de ontwikkelaarsmodus.

1. Schakel de **ontwikkelaarsmodus** in via Decky → Algemene instellingen
2. Ga naar **Ontwikkelaar** in de Decky-instellingen
3. Installeer vanaf de URL:
   `https://github.com/Necrosiak/Steamcord/releases/latest/download/Steamcord.zip`
   > ⚠️ Vanaf Decky Loader 3.3 verschijnt hier een waarschuwing *Third-Party Plugin Installation*, omdat de plugin niet uit de Decky Store komt. Dat is normaal: wacht 5 seconden en bevestig. Hij verschijnt maar één keer, updates installeren zich daarna vanzelf.

Vesktop wordt de eerste keer automatisch door de plugin geïnstalleerd en gestart. Log één keer in (QR-code, of Vesktop in Bureaubladmodus) en je blijft ingelogd.

### Vereiste (scherm delen)
Schermdelen werkt meteen — de plugin installeert zijn Python-afhankelijkheid (aiohttp) automatisch bij de eerste start. GStreamer komt van het systeem.

---

## Vanaf de broncode bouwen

```bash
git clone https://github.com/Necrosiak/Steamcord
cd Steamcord
pnpm install --frozen-lockfile
pnpm run build
decky plugin build .
```

Gebruik Node.js 22, pnpm 9 en de Decky Plugin CLI (0.0.8 in de releaseworkflow). Installeer `out/Steamcord.zip` via Decky’s ontwikkelaarsinstaller. De verpakking plaatst de inhoud van `defaults/` in de pluginroot en neemt `py_modules/` mee; `defaults/` als submap kopiëren is geen gelijkwaardige installatie.

---

## 🐛 Issues & ideeën — aarzel niet!

Een bug, vreemd gedrag op jouw distributie, een ontbrekende functie?
**Open een [issue](https://github.com/Necrosiak/Steamcord/issues)** — elke
melding bepaalt direct mee wat er hierna wordt gebouwd. Vermeld als het kan:

- je distributie & versie (Bazzite 42, CachyOS, Ubuntu 24.04…) en hoe Steam draait (Gaming Mode / Big Picture / desktop)
- de pluginversie (Instellingen → Update) en of Vesktop flatpak of native is
- wat je deed, wat je verwachtte, wat er in plaats daarvan gebeurde
- logs: `~/homebrew/logs/Steamcord/` en `journalctl -b | grep -i steamcord`

Featureverzoeken en "het werkt!"-meldingen op ongewone setups zijn net zo waardevol.

## Met dank aan

- Origineel project: [marios8543/Deckcord](https://github.com/marios8543/Deckcord) — architectuur, BrowserView, GStreamer scherm delen
- [@aagaming](https://github.com/AAGaming00) — microfoonondersteuning via de SteamClient-tab (WebRTC-relay)
- [@Epictek](https://github.com/Epictek) — basis van het aanmelden met QR-code
- [@jessebofill](https://github.com/jessebofill) — code voor het patchen van het Steam-menu
- [Vesktop / Vencord](https://github.com/Vencord/Vesktop) — de native Discord-client die Steamcord aanstuurt
- [@SilvertongueRED](https://github.com/SilvertongueRED) — de **Windows-port** uit de fork [Steamcord-for-Windows](https://github.com/SilvertongueRED/Steamcord-for-Windows) ([#85](https://github.com/Necrosiak/Steamcord/pull/85)), die de aanknopingspunten voor Windows-ondersteuning liet zien (in v1.43.0)
- [@theupriser](https://github.com/theupriser) — **item in het Steam-hoofdmenu** dat de uitgebreide weergave opent ([#80](https://github.com/Necrosiak/Steamcord/pull/80), sinds v1.42.4)
- [@mweitl](https://github.com/mweitl) — **Discord-status voor Battle.net-games onder Proton**, met een kant-en-klare patch ([#81](https://github.com/Necrosiak/Steamcord/issues/81), sinds v1.42.4), en **serverbijnamen in de spraak-overlay** ([#124](https://github.com/Necrosiak/Steamcord/pull/124), sinds v1.48.5)
- [@deathtenk](https://github.com/deathtenk) — **Decky's gedeelde meldingen blijven ongemoeid**, die van andere plugins werken weer ([#78](https://github.com/Necrosiak/Steamcord/pull/78), sinds v1.42.3)
- [@bookcasey](https://github.com/bookcasey) — het **ophang-icoon**: een telefoon in plaats van een stekker, uit de [Steamcord-fork](https://github.com/bookcasey/Steamcord) (sinds v1.38.0)
- [@borborisovai](https://github.com/borborisovai) — **proxy-ondersteuning voor Discord**, uit de fork [Steamcord-proxysupport](https://github.com/borborisovai/Steamcord-proxysupport) (sinds v1.45.0)
- [@simonesessa](https://github.com/simonesessa) — **scherm delen via de eigen knop van Vesktop** in Bureaubladmodus, met regressietest ([#94](https://github.com/Necrosiak/Steamcord/pull/94), sinds v1.45.0)

## AI-vermelding

Bij het maken van dit project is AI (Claude van Anthropic en Codex van OpenAI) gebruikt — voor reverse engineering, ontwikkeling en documentatie. **Niet** voor beeld of creatief schrijven. Alles wat wordt gepubliceerd is door een mens nagekeken, en het resultaat blijft mijn verantwoordelijkheid. Als je daar moeite mee hebt, weet je het nu.

## Steun de ontwikkeling

Als dit project nuttig voor je is, kun je de verdere ontwikkeling steunen via [Ko-fi](https://ko-fi.com/nekyron).

[![Steun mij op Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/nekyron)
