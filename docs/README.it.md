# Steamcord

**Discord nella Modalità Gioco di Steam** — un plugin [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) per Steam Deck / Steam Machine / Bazzite / SteamOS e Windows (Big Picture).

Chat vocale, messaggi diretti e condivisione dello schermo dal menu di accesso rapido, senza uscire dalla modalità gioco e senza un secondo dispositivo.

🌍 **Lingue:** [English](../README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md) · **Italiano** · [Português](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Русский](README.ru.md)

> **Steamcord è un progetto indipendente.** È stato inizialmente ispirato da
> [Deckcord](https://github.com/marios8543/Deckcord) (vedi Ringraziamenti), ma il codice è stato
> ampiamente riscritto e ora segue la propria direzione — non è affiliato né approvato da
> quel progetto.
>
> L’interfaccia è disponibile in 9 lingue e segue la lingua di Steam. Le nuove etichette possono apparire temporaneamente in inglese.

## Novità

- **[1.49.0](https://github.com/Necrosiak/Steamcord/releases/tag/v1.49.0) — Conversations**: messaggi privati, gruppi e canali recenti o preferiti nel QAM e nella vista estesa.
- **Stato Discord**: le modifiche aggiornano la data e rimuovono una vecchia scadenza. L’interfaccia attende la conferma del client e segnala gli errori.
- **Avatar delle notifiche**: le immagini mancanti o non valide mantengono l’avatar predefinito, anche per Clyde.
- Lo stesso ZIP per Linux e Windows. Vedi [Windows](WINDOWS.md), [Linux](OS-NOTES.md) e il [registro modifiche](../CHANGELOG.md).

Il supporto Windows si basa sul lavoro di [@SilvertongueRED](https://github.com/SilvertongueRED).

---

## Come funziona

Steamcord avvia **[Vesktop](https://github.com/Vencord/Vesktop)** — un vero client Discord nativo — invisibile in background, e lo pilota tramite il Chrome DevTools Protocol. Il plugin vi inietta un piccolo client ed espone tutto nel **menu di accesso rapido** di Steam.

Il passaggio al nativo risolve i problemi difficili del vecchio approccio a browser nascosto: **il tuo microfono e l'audio vocale funzionano in modo nativo**, esattamente come nell'app desktop di Discord — niente trucchi di cattura, niente aggiramenti dell'autoplay. Vesktop viene avviato (e installato se manca) automaticamente, resta connesso dopo i riavvii e non ha mai bisogno di una finestra desktop in Modalità Gioco.

---

## Funzioni

Voce, messaggi e conversazioni sono comuni a Linux e Windows. Routing audio Linux, overlay in gioco e scorciatoie vocali del controller hanno requisiti specifici della piattaforma: vedi [Windows](WINDOWS.md#linux-only-features) e [Linux](OS-NOTES.md).

- **Un Discord per account Steam (multi-sessione)** — Ogni utente Steam della macchina ha **il proprio profilo Discord**: cambia account Steam e Steamcord cambia Discord automaticamente in pochi secondi (la prima volta mostra il login QR; poi ogni sessione viene ricordata). Nessuno finisce nel Discord di qualcun altro.
- **Accesso con codice QR** — Scansiona un codice QR con l'app mobile di Discord per accedere all'istante. Sul telefono: *Discord → Impostazioni → Scansiona QR Code*, poi inquadra il codice mostrato nel pannello. Nessuna password da digitare sulla Deck.
- **Risoluzione del CAPTCHA, senza Modalità Desktop** — Discord a volte mette un CAPTCHA sulla sua pagina di accesso; finché non viene risolto non emette alcun ticket di accesso e il codice QR si rigenera all'infinito. Steamcord lo rileva e replica la pagina di accesso in Modalità Gioco per risolvere la sfida con il controller: la croce direzionale muove il puntatore, A fa clic.
- **Navigazione unificata** — Schede **Vocale / Testo / ⚙️ Impostazioni** in alto, con un selettore **Server / MP** condiviso sotto: lo stesso interruttore di sorgente vale per la voce e per il testo.
- **Chat vocale** — Entra nei canali vocali e ascolta tutti, con ogni membro mostrato in tempo reale (anello quando parla, badge muto/audio disattivato), un cursore del volume per persona (0–200 %) **e un muto locale per persona** (silenzia qualcuno solo per te, senza che lo sappia). Microfono e audio nativi (Vesktop).
- **Audio Gioco / Discord** — Un cursore nella chiamata bilancia gioco e Discord nelle cuffie, come il mix della chat PlayStation. Cambia solo ciò che senti tu: chiamata e Go Live restano invariati.
- **Messaggi diretti (MP e gruppi)** — Sfoglia le tue conversazioni e avvia/entra in chiamate vocali con gli amici direttamente dal menu di accesso rapido. Le chiamate attive sono evidenziate.
- **Browser vocale dei server** — Vedi quali canali vocali hanno persone (con gli avatar) prima di entrare.
- **Chat testuale — server *e* MP** — Leggi e rispondi a un canale di un server **o a una conversazione privata** dal QAM (campo a larghezza piena, la tastiera di Steam si apre da sola). **Le immagini allegate appaiono come miniature** (caricate solo mentre il canale è aperto) e **i link si aprono nel browser della Modalità Gioco**. Scorrimento automatico all'ultimo messaggio.
- **Stato Discord sul tuo nome** — Il tuo **nome utente cliccabile** in alto mostra lo stato attuale; toccalo per cambiarlo. Una sincronizzazione automatica opzionale fa **seguire a Discord il tuo stato Steam** in background; scegliere uno stato a mano torna alla modalità manuale.
- **Selezione dei dispositivi audio** — Dalle Impostazioni scegli il dispositivo di **uscita (audio Discord)** e di **ingresso (microfono)** — *Auto (predefinito di sistema)* o uno specifico, ad es. mandare l'audio Discord solo alle **cuffie** mentre il gioco resta sull'HDMI. Un pulsante **Ricarica dispositivi audio** fa rileggere i dispositivi al sistema e a Discord — per un microfono non rilevato in modalità Gioco.
- **Muto / Audio disattivato / Disconnetti** — Controlli vocali con un tocco dal QAM.
- **Condivisione schermo** — Condividi l'intero schermo in un canale vocale (Go Live), nativamente in Desktop, Big Picture e Modalità Gioco. In Modalità Gioco Steamcord fornisce un piccolo portale ScreenCast (`portal_shim.py`) che consegna a Chromium il nodo PipeWire di gamescope usato dalla registrazione Steam. L'audio del gioco passa attraverso un ponte isolato, quindi l'audio delle chiamate Discord non torna mai nello stream. Non servono moduli del kernel né scritture nel rootfs. Il relay WebRTC GStreamer e il pulsante della fotocamera virtuale **«Condividi schermo (modalità gioco)»** (v4l2loopback) restano come fallback; il pulsante della videocamera è nascosto finché non attivi *Mostra condivisione con videocamera virtuale* nelle impostazioni.
- **Guardare uno stream tiene lo schermo acceso** — mentre guardi il Go Live di qualcuno (nel pannello, nella vista ampliata o nella griglia a schermo intero), il salvaschermo di SteamOS viene disattivato e poi rimesso esattamente com'era. Disattivabile nelle Impostazioni; l'attenuazione dello schermo e la sospensione automatica non vengono mai toccate.
- **Condivisione dell'audio di gioco** — Trasmetti il suono del tuo gioco nel canale vocale **insieme alla tua voce**. Due cursori di mixaggio (🎙️ voce / 🎮 gioco) regolano ciò che sentono gli altri, mentre tu continui a sentire il gioco normalmente — e funziona anche **senza microfono fisico** (il plugin crea un ingresso virtuale *Steamcord Mic*).
- **Notifiche in gioco** — Le chiamate MP in arrivo e le menzioni appaiono come **notifiche native di Steam (popup + suono)**, rispettando il tuo stato Discord (silenziate quando invisibile / non disturbare). Un messaggio suona da entrambi i lati (il suono di Discord e quello di Steam): nelle impostazioni delle notifiche scegli quale tenere — Discord per impostazione predefinita.
- **Aprire le notifiche** — Selezionando un messaggio privato o una menzione del server si apre la conversazione sul messaggio giusto. Una chiamata in arrivo apre la finestra Steamcord per rispondere o rifiutare; entrambe le finestre usano lo stile scuro di Steamcord.
- **🕹️ Scorciatoia controller per la voce** — Cattura **qualsiasi combinazione di tasti del tuo controller** e assegnala al **muto (interruttore)** o al **push-to-talk**. Funziona anche in gioco con il QAM chiuso, con uno **Steam Controller (2026)**, il **controller integrato dello Steam Deck** o un gamepad standard (Xbox, DualSense, Switch 2, 8BitDo…). Si configura nella scheda Impostazioni.
- **Invio di screenshot** — Invia uno screenshot di Steam direttamente nella conversazione aperta.
- **[Vencord](https://vencord.dev/)** è integrato in Vesktop, dando accesso al suo ecosistema di plugin.
- **Salvare gli allegati** — Qualsiasi file pubblicato in una conversazione può essere salvato nella cartella Download: immagini, video e tutto il resto (PDF, archivi, log) che prima appariva solo come un numero. Immagini e video si aprono a schermo intero nel pannello, non nel browser di Steam.
- **Inoltrare i messaggi** — Inviare un messaggio, con le sue immagini e i suoi file, a un altro canale o a un messaggio diretto senza uscire dal gioco. Il nome dell'autore lo accompagna.
- **Eventi programmati** — Vedere cosa sta per iniziare sui vostri server, aprire un evento per il suo banner, la sua descrizione e i partecipanti, e unirsi direttamente al canale vocale di un evento già in corso.
- **🖥️ Vista estesa (proof of concept)** — Un Discord a schermo intero, aperto dall'icona accanto al tuo nome: DM con l'attività di ogni persona, **amici** (attività, scrivere a chiunque, chiamare, aggiungere per nome utente, richieste), **server** che si aprono in **membri per ruolo**, eventi, canali testuali e vocali con la loro **chat del canale**, tutti gli eventi in un unico posto, la chiamata in corso e le impostazioni. Le chat si aprono dentro la vista; **L1 / R1** vanno indietro e avanti, **B** risale di un livello: esce da una chat o dai membri di un server, poi restituisce il pannello di accesso rapido, che la barra laterale offre anche come pulsante. Le impostazioni del pannello scelgono quale dei due apre l'icona di Steamcord; **Y** su una persona apre Profilo, Messaggio, Chiama e le azioni di amicizia e blocco. Uscire dalla vista non chiude mai una chiamata. L'oscuramento dello sfondo si regola nelle impostazioni, fino a nasconderlo del tutto. *Ancora un proof of concept: sono previsti bug, le segnalazioni sono benvenute.*
- **Modalità streamer** — Mentre sei in diretta (Go Live di Discord, o uno stream o una registrazione [BoneCast](https://github.com/Necrosiak/BoneCast)), le notifiche vengono trattenute per non finire nel video e mostrate dopo. *Sempre attiva* copre OBS e altri software di streaming.
- **Nome visualizzato** — Il pannello mostra il tuo nome visualizzato Discord invece del login, e puoi cambiarlo dalle Impostazioni.
- 🐧 **Compatibilità** — lavoriamo attivamente per supportare ogni OS in grado di eseguire Steam in modalità gioco / Big Picture (Linux e Windows, secondo la funzione): rilevamento portabile, dipendenze Python incluse, nessuna assunzione specifica di distribuzione. Note per distribuzione: [OS-NOTES.md](OS-NOTES.md).

---

## Conversazioni recenti e preferite

1. **QAM:** Steamcord → scheda del testo → **Conversations**, nei messaggi privati o nei server.
2. **Vista estesa:** **Conversations** nella barra laterale.
3. **Recent** mostra le conversazioni recenti, **Favorites** quelle preferite. Seleziona una riga per aprire la chat e usa la stella per aggiungere o rimuovere un preferito.

La lista registra le chat aperte e i messaggi inviati con successo da Steamcord. Riutilizza i messaggi privati fissati e mostra prima i preferiti. La lista separata dei messaggi privati segue ancora l’ultimo messaggio inviato/ricevuto. La cronologia è limitata e locale per ogni account Discord: salva ID dei canali, non messaggi, e non si sincronizza tra dispositivi. I canali non più accessibili vengono nascosti. Le due interfacce condividono le liste.

---

## 📸 Screenshot

<p align="center">
  <img src="img/steamcord-qam-servers.jpg" width="49%" alt="Pannello Steamcord nel menu di accesso rapido, elenco server"/>
  <img src="img/steamcord-qam-call.jpg" width="49%" alt="Pannello Steamcord durante una chiamata vocale"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-friends.jpg" width="49%" alt="Vista estesa, amici online con la loro attività"/>
  <img src="img/steamcord-expanded-servers.jpg" width="49%" alt="Vista estesa, elenco server"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-chat.jpg" width="49%" alt="Vista estesa, chat aperta nella vista"/>
  <img src="img/steamcord-expanded-call.jpg" width="49%" alt="Vista estesa, chiamata in corso"/>
</p>

## 📺 Ne parlano

[![Gaming On Steam — Steamcord](https://i.ytimg.com/vi/lTR5N7Zerls/hqdefault.jpg)](https://www.youtube.com/watch?v=lTR5N7Zerls)

Video e guida scritta di **[Gaming On Steam](https://www.youtube.com/@gaming_onsteam)** — [guarda il video](https://www.youtube.com/watch?v=lTR5N7Zerls) · [leggi la guida](https://gamingonsteam.com/2026/10/21/steam-deck-guide-steamcord-discord-gaming-mode). Grazie!

## Installazione

> **Non ancora sul Decky Store.** Installazione manuale tramite la modalità sviluppatore.

1. Attiva la **modalità sviluppatore** in Decky → Impostazioni generali
2. Vai su **Sviluppatore** nelle impostazioni di Decky
3. Installa dall'URL:
   `https://github.com/Necrosiak/Steamcord/releases/latest/download/Steamcord.zip`
   > ⚠️ Da Decky Loader 3.3 qui compare un avviso di *installazione di plugin di terze parti*, perché il plugin non proviene dal Decky Store. È normale: attendi 5 secondi e conferma. Compare una sola volta, poi gli aggiornamenti si installano da soli.

Vesktop viene installato e avviato automaticamente dal plugin al primo avvio. Accedi una sola volta (codice QR, o Vesktop in Modalità Desktop) e resti connesso.

### Requisito (condivisione schermo)
La condivisione dello schermo funziona subito: il plugin installa automaticamente la sua dipendenza Python (aiohttp) al primo avvio. GStreamer è fornito dal sistema.

---

## Compilare dai sorgenti

```bash
git clone https://github.com/Necrosiak/Steamcord
cd Steamcord
pnpm install --frozen-lockfile
pnpm run build
decky plugin build .
```

Servono Node.js 22, pnpm 9 e Decky Plugin CLI (0.0.8 nel workflow di release). Installa `out/Steamcord.zip` con l’installer per sviluppatori di Decky. Il pacchetto colloca il contenuto di `defaults/` nella radice e include `py_modules/`; copiare `defaults/` come sottocartella non equivale a installare il pacchetto.

---

## 🐛 Issue e idee — non esitate!

Un bug, un comportamento strano sulla vostra distribuzione, una funzione che
manca? **Aprite una [issue](https://github.com/Necrosiak/Steamcord/issues)** —
ogni segnalazione orienta direttamente ciò che verrà costruito dopo. Includete
se possibile:

- distribuzione e versione (Bazzite 42, CachyOS, Ubuntu 24.04…) e come gira Steam (modalità gioco / Big Picture / desktop)
- la versione del plugin (Impostazioni → Aggiornamento) e se Vesktop è flatpak o nativo
- cosa avete fatto, cosa vi aspettavate, cosa è successo invece
- i log: `~/homebrew/logs/Steamcord/` e `journalctl -b | grep -i steamcord`

Le richieste di funzionalità e i «funziona!» su configurazioni insolite valgono altrettanto.

## Ringraziamenti

- Progetto originale: [marios8543/Deckcord](https://github.com/marios8543/Deckcord) — architettura, BrowserView, condivisione schermo GStreamer
- [@aagaming](https://github.com/AAGaming00) — supporto microfono tramite la scheda SteamClient (relay WebRTC)
- [@Epictek](https://github.com/Epictek) — base dell'accesso con QR Code
- [@jessebofill](https://github.com/jessebofill) — codice per il patching del menu Steam
- [Vesktop / Vencord](https://github.com/Vencord/Vesktop) — il client Discord nativo che Steamcord pilota
- [@SilvertongueRED](https://github.com/SilvertongueRED) — il **port per Windows** del fork [Steamcord-for-Windows](https://github.com/SilvertongueRED/Steamcord-for-Windows) ([#85](https://github.com/Necrosiak/Steamcord/pull/85)), che ha indicato i punti di integrazione del supporto Windows (in v1.43.0)
- [@theupriser](https://github.com/theupriser) — **voce nel menu principale di Steam** che apre la vista estesa ([#80](https://github.com/Necrosiak/Steamcord/pull/80), da v1.42.4)
- [@mweitl](https://github.com/mweitl) — **stato Discord per i giochi Battle.net con Proton**, con una patch pronta ([#81](https://github.com/Necrosiak/Steamcord/issues/81), da v1.42.4), e i **nickname del server nell’overlay vocale** ([#124](https://github.com/Necrosiak/Steamcord/pull/124), da v1.48.5)
- [@deathtenk](https://github.com/deathtenk) — **le notifiche condivise di Decky restano intatte**, quelle degli altri plugin tornano a funzionare ([#78](https://github.com/Necrosiak/Steamcord/pull/78), da v1.42.3)
- [@bookcasey](https://github.com/bookcasey) — l’**icona per riagganciare**: un telefono invece di una spina, dal [fork di Steamcord](https://github.com/bookcasey/Steamcord) (da v1.38.0)
- [@borborisovai](https://github.com/borborisovai) — **supporto proxy per Discord**, dal fork [Steamcord-proxysupport](https://github.com/borborisovai/Steamcord-proxysupport) (da v1.45.0)
- [@simonesessa](https://github.com/simonesessa) — **condivisione schermo dal pulsante di Vesktop** in modalità Desktop, con test di regressione ([#94](https://github.com/Necrosiak/Steamcord/pull/94), da v1.45.0)

## Nota sull'IA

L'IA (Claude di Anthropic e Codex di OpenAI) è stata usata nella realizzazione di questo progetto: per reverse engineering, sviluppo e documentazione. **Non** per grafica o scrittura creativa. Tutto ciò che viene pubblicato è riletto da un umano, e il risultato resta sotto la mia responsabilità. Se la cosa ti dà fastidio, ora lo sai.

## Sostieni lo sviluppo

Se questo progetto ti è utile, puoi sostenere il suo sviluppo continuo su [Ko-fi](https://ko-fi.com/nekyron).

[![Sostienimi su Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/nekyron)
