# Steamcord: Funkcje

[← Powrót do README](README.pl.md) · [Wersja angielska](FEATURES.md) jest najbardziej aktualna.

## Jak to działa

Steamcord uruchamia **[Vesktop](https://github.com/Vencord/Vesktop)** — prawdziwego, natywnego klienta Discord — niewidocznie w tle i steruje nim przez Chrome DevTools Protocol. Wtyczka wstrzykuje do niego mały klient i udostępnia wszystko w **menu szybkiego dostępu** Steam.

Przejście na natywność rozwiązuje trudne problemy starego podejścia z ukrytą przeglądarką: **twój mikrofon i dźwięk głosowy działają natywnie**, dokładnie jak w desktopowej aplikacji Discord — bez sztuczek przechwytywania, bez obejść autoodtwarzania. Vesktop jest uruchamiany (i instalowany, jeśli go brak) automatycznie, pozostaje zalogowany po restarcie i nigdy nie potrzebuje okna pulpitu w trybie gry.

## Funkcje

Głos, wiadomości i rozmowy są wspólne dla Linuksa i Windows. Routing dźwięku Linuksa, nakładki w grze i skróty głosowe kontrolera mają wymagania zależne od platformy: zobacz [Windows](WINDOWS.md#linux-only-features) i [Linux](OS-NOTES.md).

- **Jeden Discord na konto Steam (multi-sesja)** — Każdy użytkownik Steam na maszynie ma **własny profil Discorda**: zmień konto Steam, a Steamcord automatycznie przełączy Discorda w kilka sekund (za pierwszym razem pokaże logowanie QR; potem każda sesja jest zapamiętana). Nikt nie trafi na cudzego Discorda.
- **Logowanie kodem QR** — Zeskanuj kod QR aplikacją Discord na telefonie, aby zalogować się natychmiast. Na telefonie: *Discord → Ustawienia → Skanuj kod QR*, a następnie wyceluj w kod pokazany w panelu. Bez wpisywania hasła na Decku.
- **Rozwiązywanie CAPTCHA, bez Trybu Pulpitu** — Discord czasami umieszcza CAPTCHA na swojej stronie logowania; dopóki nie zostanie rozwiązana, nie wydaje żadnego biletu logowania, a kod QR odświeża się w nieskończoność. Steamcord to wykrywa i odwzorowuje stronę logowania w Trybie Gry, byś rozwiązał zadanie padem: krzyżak przesuwa wskaźnik, A klika.
- **Prosta nawigacja** — Jeden rząd kart: **PW / Serwery / ⚙️ Ustawienia**, a podczas rozmowy także karta połączenia. Każdy serwer pokazuje razem kanały tekstowe i głosowe, każdy wiersz PW ma przycisk połączenia, a otwarty czat zajmuje całe menu.
- **Czat głosowy** — Dołączaj do kanałów głosowych i słysz wszystkich, każdy członek pokazany na żywo (pierścień mówienia, plakietki wyciszenia/ogłuszenia), suwak głośności na osobę (0–200 %) **oraz lokalne wyciszenie na osobę** (wycisz kogoś tylko dla siebie, bez jego wiedzy). Mikrofon i dźwięk są natywne (Vesktop).
- **Dźwięk Gra / Discord** — Suwak w rozmowie wyważa grę i Discorda w słuchawkach, jak miks czatu na PlayStation. Zmienia się tylko to, co słyszysz ty: rozmowa i Go Live pozostają bez zmian.
- **Wiadomości prywatne (DM i grupy)** — Przeglądaj rozmowy oraz rozpoczynaj/dołączaj do połączeń głosowych ze znajomymi bezpośrednio z menu szybkiego dostępu. Aktywne połączenia są wyróżnione.
- **Przeglądarka głosowa serwerów** — Zobacz, w których kanałach głosowych są ludzie (z awatarami), zanim dołączysz.
- **Czat tekstowy — serwery *i* DM** — Czytaj i odpowiadaj na kanale serwera **lub w prywatnej rozmowie** z poziomu QAM (pole na całą szerokość, klawiatura Steam otwiera się sama). **Załączone obrazy pokazują się jako miniatury** (ładowane tylko gdy kanał jest otwarty), a **linki otwierają się w przeglądarce trybu gry**. Automatyczne przewijanie do najnowszej wiadomości.
- **Status Discord na twojej nazwie** — Twoja **klikalna nazwa użytkownika** u góry pokazuje aktualny status; stuknij ją, aby go zmienić. Opcjonalna automatyczna synchronizacja sprawia, że Discord **podąża za twoim statusem Steam** w tle; ręczny wybór statusu przełącza z powrotem na tryb ręczny.
- **Wybór urządzeń audio** — W Ustawieniach wybierz urządzenie **wyjściowe (dźwięk Discorda)** i **wejściowe (mikrofon)** — *Auto (domyślne systemowe)* lub konkretne, np. dźwięk Discorda tylko na **słuchawki**, podczas gdy gra zostaje na HDMI. Przycisk **Przeładuj urządzenia audio** każe systemowi i Discordowi ponownie odczytać urządzenia — gdy mikrofon nie jest wykrywany w trybie gry.
- **Wycisz / Ogłusz / Rozłącz** — Sterowanie głosem jednym dotknięciem z QAM.
- **Udostępnianie ekranu** — Udostępniaj cały ekran na kanale głosowym (Go Live), natywnie w trybie pulpitu, Big Picture i gry. W trybie gry Steamcord udostępnia mały portal ScreenCast (`portal_shim.py`), który przekazuje Chromium węzeł PipeWire gamescope używany przez Steam Game Recording. Dźwięk gry przechodzi przez odizolowany most, więc dźwięk rozmów Discord nigdy nie wraca do streamu. Nie wymaga modułu jądra ani zapisu do rootfs. Przekaźnik GStreamer WebRTC i przycisk wirtualnej kamery **„Udostępnij ekran (tryb gry)”** (v4l2loopback) pozostają ścieżkami awaryjnymi; przycisk kamery jest ukryty, dopóki w Ustawieniach nie włączysz *Pokaż udostępnianie przez wirtualną kamerę*.
- **Oglądanie streama nie pozwala wygasić ekranu** — gdy oglądasz czyjś Go Live (w panelu, widoku rozszerzonym lub siatce pełnoekranowej), wygaszacz ekranu SteamOS zostaje wyłączony, a potem przywrócony dokładnie taki, jaki był. Można to wyłączyć w Ustawieniach; przyciemnianie ekranu i automatyczne uśpienie nigdy nie są ruszane.
- **Udostępnianie dźwięku gry** — Przesyłaj dźwięk swojej gry na kanał głosowy **razem ze swoim głosem**. Dwa suwaki miksu (🎙️ głos / 🎮 gra) decydują, co słyszą inni, podczas gdy ty dalej normalnie słyszysz grę — i działa to nawet **bez fizycznego mikrofonu** (wtyczka tworzy wirtualne wejście *Steamcord Mic*).
- **Powiadomienia w grze** — Przychodzące połączenia DM i wzmianki pojawiają się jako **natywne powiadomienia Steam (popup + dźwięk)**, respektując twój status Discord (wyciszone przy niewidoczny / nie przeszkadzać). Wiadomość brzmi z obu stron naraz (dźwięk Discorda i Steam): w ustawieniach powiadomień wybierasz, który zostawiasz — domyślnie Discord.
- **Otwieranie powiadomień** — Wybranie DM lub wzmianki na serwerze otwiera rozmowę przy właściwej wiadomości. Połączenie przychodzące otwiera okno Steamcord z opcjami odbioru i odrzucenia; oba okna mają ciemny styl Steamcord.
- **🕹️ Skrót kontrolera do głosu** — Przechwyć **dowolną kombinację przycisków kontrolera** i przypisz ją do **wyciszenia (przełącznik)** lub **push-to-talk**. Działa także w grze przy zamkniętym QAM, ze **Steam Controller (2026)**, **wbudowanym kontrolerem Steam Decka** lub zwykłym padem (Xbox, DualSense, Switch 2, 8BitDo…). Konfiguracja w zakładce Ustawienia.
- **Wysyłanie zrzutów ekranu** — Wyślij zrzut ekranu Steam prosto do otwartej rozmowy.
- **[Vencord](https://vencord.dev/)** jest wbudowany w Vesktop, dając dostęp do swojego ekosystemu wtyczek.
- **Zapisywanie załączników** — Każdy plik opublikowany w rozmowie można zapisać w folderze Pobrane: obrazy, filmy oraz wszystko inne (pliki PDF, archiwa, dzienniki), co wcześniej pojawiało się wyłącznie jako liczba. Obrazy i filmy otwierają się na pełnym ekranie w panelu, a nie w przeglądarce Steam.
- **Przekazywanie wiadomości** — Wysłanie wiadomości wraz z jej obrazami i plikami na inny kanał lub do wiadomości prywatnej bez wychodzenia z gry. Nazwa autora jest przekazywana razem z nią.
- **Zaplanowane wydarzenia** — Sprawdzenie, co wkrótce się odbędzie na Twoich serwerach, otwarcie wydarzenia, aby zobaczyć jego baner, opis i uczestników, oraz dołączenie do kanału głosowego trwającego wydarzenia.
- **🖥️ Widok rozszerzony (proof of concept)** — Discord na pełnym ekranie, otwierany ikoną obok twojej nazwy: wiadomości prywatne z aktywnością każdej osoby, **znajomi** (aktywność, pisanie do każdego, połączenia, dodawanie po nazwie użytkownika, zaproszenia), **serwery** rozwijane w **członków według ról**, wydarzenia, kanały tekstowe i głosowe z ich **czatem kanału**, wszystkie wydarzenia w jednym miejscu, bieżące połączenie i ustawienia. Czaty otwierają się w widoku; **L1 / R1** cofają i przechodzą dalej, **B** wraca o jeden poziom: wychodzi z czatu albo z listy członków serwera, a potem oddaje panel szybkiego dostępu, który pasek boczny udostępnia też jako przycisk. Ustawienia panelu decydują, co otwiera ikona Steamcord; **Y** na osobie otwiera Profil, Wiadomość, Połączenie oraz akcje znajomych i blokowania. Wyjście z widoku nigdy nie kończy połączenia. Przyciemnienie tła ustawisz w ustawieniach — aż do całkowitego zasłonięcia. *Nadal proof of concept — spodziewaj się błędów, zgłoszenia mile widziane.*
- **Tryb streamera** — Podczas transmisji (Discord Go Live albo stream lub nagranie [BoneCast](https://github.com/Necrosiak/BoneCast)) powiadomienia są wstrzymywane, żeby nie trafiły do wideo, i pokazywane później. *Zawsze włączony* obejmuje OBS i inne programy do streamowania.
- **Nazwa wyświetlana** — Panel pokazuje twoją nazwę wyświetlaną z Discorda zamiast loginu, a zmienisz ją w Ustawieniach.
- 🐧 **Kompatybilność** — aktywnie pracujemy nad wsparciem każdego systemu zdolnego uruchomić Steam w trybie gry / Big Picture (Linux i Windows, zależnie od funkcji): przenośna detekcja, dołączone zależności Pythona, brak założeń specyficznych dla dystrybucji. Notatki dla dystrybucji: [OS-NOTES.md](OS-NOTES.md).

## Ostatnie i ulubione rozmowy

1. **QAM:** naciśnij kopertę obok swojej nazwy.
2. **Widok rozszerzony:** **Conversations** na pasku bocznym.
3. **Recent** pokazuje ostatnie rozmowy, a **Favorites** ulubione. Wybierz wiersz, aby otworzyć czat; gwiazdka dodaje lub usuwa ulubioną rozmowę.

Lista zapisuje czaty otwarte i wiadomości pomyślnie wysłane przez Steamcord. Wykorzystuje istniejące przypięcia wiadomości prywatnych; ulubione są na początku. Oddzielna lista wiadomości prywatnych nadal śledzi ostatnią wysłaną/odebraną wiadomość. Historia jest ograniczona i lokalna dla każdego konta Discord: przechowuje identyfikatory kanałów, nie treść wiadomości, i nie synchronizuje się między urządzeniami. Niedostępne kanały są ukrywane. Oba widoki współdzielą listy.

## 📸 Zrzuty ekranu

<p align="center">
  <img src="img/steamcord-qam-call.jpg" width="49%" alt="Panel Steamcord podczas rozmowy głosowej"/>
  <img src="img/steamcord-expanded-dms.jpg" width="49%" alt="Widok rozszerzony, wiadomości prywatne z ikonami statusu"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-friends.jpg" width="49%" alt="Widok rozszerzony, znajomi online z aktywnością"/>
  <img src="img/steamcord-expanded-servers.jpg" width="49%" alt="Widok rozszerzony, lista serwerów"/>
</p>
<p align="center">
  <img src="img/steamcord-expanded-chat.jpg" width="49%" alt="Widok rozszerzony, czat otwarty w widoku"/>
  <img src="img/steamcord-expanded-call.jpg" width="49%" alt="Widok rozszerzony, bieżące połączenie"/>
</p>
