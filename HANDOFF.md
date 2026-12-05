# WarBracket – przekazanie projektu

Plik dla osoby (i dla Claude) przejmującej pracę na nowym urządzeniu. Stan na **28.09.2026 (wieczór)**.
Claude: przeczytaj najpierw ten plik, potem `CLAUDE.md`, `README.md` i dokumenty z `docs/`.

## 1. Czym jest projekt

**WarBracket** (dawniej Skirmish Chronicle) to aplikacja PWA (mobile first) do prowadzenia turniejów, lig i własnych gier
w bitewniaku **Eldfall Chronicles**. Autor i właściciel produktu: Filip. Interfejs po polsku i angielsku.

Najważniejsze możliwości (wszystko działa lokalnie u Filipa):

- konta (e-mail + hasło, opcjonalnie Google/Discord), profil, ranking ELO;
- turnieje indywidualne i drużynowe (2–5 graczy): **Swiss**, **eliminacje**, **round robin**, opcjonalny top cut;
- zapisy, lista rezerwowa, wyzwania na 1. rundę, pary organizatora;
- plan rund: scenariusz, metoda parowania, kolejność stołów (losowo / wg punktów), czas rundy;
- wyniki: gracz wpisuje, przeciwnik potwierdza **tylko jeśli ma to włączone w ustawieniach konta**
  (domyślnie wynik jest od razu ostateczny); organizator może ustawić każdy wynik;
- tryb szczegółowy gry: punkty tura po turze (oboje gracze mogą wpisywać obie strony), losowanie scheme;
- rozpiski (warbandy) z walidacją z `content/units.xlsx` i `content/items.xlsx`;
- kary, tabela, klasyfikacja końcowa (dla drużyn: drużyny + wyniki ich graczy), drabinka;
- zegar rundy, wezwanie sędziego, powiadomienia w aplikacji (dzwonek, bez e-maili);
- odświeżanie na żywo (SSE) i tryb offline: wyniki i punkty tur wpisane bez zasięgu wysyłają się po powrocie sieci;
- ligi (punkty z turniejów × mnożnik rangi, gry własne, ELO ligowe), gry własne z rozpiskami;
- statystyki w profilu (postacie, frakcje, misje – wykresy).

## 2. Technologia i struktura

| Część | Technologia |
| --- | --- |
| `backend/` | Java 21, Spring Boot 3.5, Spring Security (JWT w ciasteczkach HttpOnly + CSRF), JPA, PostgreSQL, Flyway, Gradle (Kotlin DSL) |
| `frontend/` | Next.js 16 (App Router, Turbopack), React 19, Tailwind 4, komponenty w stylu shadcn/ui, next-intl |
| `docker-compose.yml` | PostgreSQL 17 + Mailpit (poczta testowa, http://localhost:8025) |

```
backend/src/main/java/com/skirmishchronicle/
  identity/      konta, logowanie, sesje, ustawienia (MeController)
  tournament/    turnieje, rundy, drużyny, gry, rozpiski (domain / repo / service / web)
  pairing/       silniki parowań bez frameworka: SwissPairer (Blossom), KnockoutBracket, RoundRobinSchedule
  rating/        ELO (start 1500, K = 32)
  league/ friendly/ profile/ notification/ content/ audit/ config/ common/
backend/src/main/resources/db/migration/   V1 … V12 (Flyway)
backend/src/main/resources/content/        eldfall-core.json, eldfall-armies.json (z tools/import_units.py)
frontend/src/app/                          strony (tournaments, leagues, players, games, account, scenarios…)
frontend/src/components/                   komponenty (tournaments/, ui/, notifications/, warbands/…)
frontend/messages/pl.json, en.json         wszystkie teksty UI
tools/                                     import treści z Excela, skrypty z danymi testowymi (tools/seed)
docs/                                      opisy reguł (patrz sekcja 7)
content/                                   units.xlsx, items.xlsx – źródło rozpisek
scans/                                     skany podręcznika – NIE commitować, NIE publikować
```

## 3. Uruchomienie lokalne (Windows)

Wymagania: JDK 21, Node.js 22, Docker Desktop.

```powershell
docker compose up -d                     # baza + Mailpit + usługa zasad gry (rules, port 8090)
cd backend;  .\gradlew.bat bootRun       # http://localhost:8080 (migracje Flyway odpalają się same)
cd frontend; npm install; npm run dev    # http://localhost:3000
```

- Testy backendu: `.\gradlew.bat build` (testy integracyjne używają Testcontainers – potrzebny Docker).
- Frontend przed oddaniem: `npx tsc --noEmit`, `npx eslint src`, `npx next build`.
- Błąd `EBUSY … .next\dev\types\…` na Windows: zatrzymaj wszystkie `node.exe`, usuń `frontend\.next`,
  uruchom ponownie; pomaga wykluczenie `frontend\.next` w Windows Defender.

## 3a. Produkcja (https://warbracket.pl)

- Serwer Hetzner Cloud `46.225.172.142` (Ubuntu 24.04, 4 GB), logowanie `ssh root@46.225.172.142` kluczem Filipa.
- Stos w Dockerze: Caddy (HTTPS z Let's Encrypt, www → bez www) → frontend → backend → PostgreSQL 17
  + codzienny `pg_dump` (14 dni, wolumen `warbracket_backups`). Konfiguracja: `deploy/`, opis: `deploy/README.md`.
- Sekrety tylko na serwerze w `/opt/warbracket/.env` (hasło bazy, JWT, SMTP) – nigdy w repo.
- Wdrożenie: commit, potem `./deploy/deploy.sh` z Git Bash (wysyła ostatni commit, przebudowuje kontenery).
- Poczta: Brevo (SMTP `smtp-relay.brevo.com:587`, nadawca `no-reply@warbracket.pl`); DNS domeny w panelu
  hosting.domena.pl → Delegacje (rekordy Brevo: `brevo-code`, DKIM `brevo1/2._domainkey`, DMARC `p=none` –
  do zaostrzenia na `quarantine`/`reject`, gdy raporty będą czyste).
- `frontend/package-lock.json` generować w Linuksie, gdy Windows pominie zależności opcjonalne:
  `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W)/frontend:/app" -w /app node:22-bookworm-slim npm install --package-lock-only`.
- Stara aplikacja (repozytoria TourneyTracker, TourneyTracker-Front) usunięta z serwera 28.09.2026.

## 4. Zasady, których pilnujemy

- **Bezpieczeństwo (OWASP ASVS L2):** ciasteczka sesji HttpOnly, CSRF włączony, nigdy nie logujemy tokenów
  ani haseł, na każdym endpoincie sprawdzamy własność zasobu (IDOR). Backend nie ma być wystawiony publicznie
  (tylko za frontendem / reverse proxy).
- **Błędy API:** `throw new ApiException(status, "KOD")`, a kod dopisujemy do `errors` w `pl.json` i `en.json`.
- **Baza:** zmiany wyłącznie nowymi migracjami `V<n>__opis.sql` (Hibernate ma `ddl-auto=validate`).
  Następna wolna: **V30**.
- **Teksty UI:** zawsze w obu plikach `messages/pl.json` i `messages/en.json`.
- **Mobile first:** żaden widok nie może przewijać się na boki na telefonie (~390 px). Tabele na telefonie
  chowają kolumny (`hidden sm:table-cell`) i pokazują skrót pod nazwą.
- **Wygląd:** jeden ciemny motyw (granat + cyjan), tokeny w `frontend/src/app/globals.css`, `<html class="dark">`.
  Logo/ikony PWA: `frontend/public/icon-*.png`, `logo.png`, `src/app/icon.png`, `apple-icon.png`, `favicon.ico`.
- **Prawa autorskie:** nie przepisujemy tekstu podręcznika dosłownie; `scans/` nigdy do repo ani do sieci.
- W JPA: encję uzupełniamy **przed** `save()` (Hibernate wstawia stan z chwili `persist`).

## 5. Ustalone reguły gry i turnieju

- **Swiss:** jedna gra na rundę, bez rewanżów, BYE maks. raz (dla najsłabszego). Kolejność w tabeli: wygrane →
  duże punkty (minus kary) → małe punkty; remis liczy się jak porażka w liczbie wygranych, BYE jak wygrana.
  Parowanie to dopasowanie o minimalnym koszcie. Koszty są leksykograficzne, w kolejności ważności:
  różnica wygranych → preferencje miękkie (klub > frakcja > miasto) → kto spada do niższej grupy
  (najniżej sklasyfikowany) → kwadrat odległości w tabeli. Dwie ostatnie reguły działają do 64 uczestników,
  powyżej jest prostsze liczenie liniowe (ochrona przed przepełnieniem liczb).
- **Runda 1:** losowo / ELO silny z silnym / ELO górna połowa vs dolna. Plan rund może nadpisać metodę dowolnej rundy.
- **Eliminacje:** pojedyncze, rozstawienie potęgą dwójki z BYE dla najwyżej rozstawionych; remis → przechodzi wyżej rozstawiony.
- **Drużyny:** stała wielkość 2–5; kapitan zakłada drużynę i zaprasza, organizator może dodać/usunąć/wycofać.
  Mecz drużynowy to gry plansza w planszę; skład domyślnie z kolejności w drużynie, kapitan (lub organizator)
  zmienia go do startu rundy, a skład przeciwnika jest ukryty. Wynik meczu: liczba wygranych gier → suma
  dużych → suma małych → remis. Opcja organizatora: unikalne frakcje w drużynie.
- **Ligi:** każdy może założyć ligę, organizator zgłasza turniej, właściciel ligi akceptuje. Punkty z turnieju:
  tabela miejsc albo duże punkty × mnożnik rangi (Lokal / Master / International). Gry własne liczą się,
  gdy obaj gracze są w lidze (W/R/P × mnożnik).
- **Gry własne:** zawsze potwierdza przeciwnik (ustawienie potwierdzania z konta dotyczy na razie tylko turniejów).
- **Treści:** Undead tylko jako sojusznik Oni; Adventurers Guild dostępny dla 4 głównych frakcji i jako
  samodzielna rozpiska; Monster Factions = Oni i Gobliny. Wzmocnienia neutralne dla wszystkich, frakcyjne
  wg frakcji rozpiski; walidujemy tylko sumę punktów.

## 6. Dane testowe (tylko lokalnie)

- `tools/seed/test1_games.sql` – 18 gier własnych z rozpiskami dla konta **test1**.
- `tools/seed/stats_player.sql` – gotowe konto **Tester** (`seed-tester@example.invalid`, hasło `DruzynyTest2026`)
  z 20 zatwierdzonymi grami własnymi (rozpiski, misje) i 12 grami między jego przeciwnikami; nie wymaga
  wcześniej założonego konta. Generator: `tools/seed/make_stats_player.py`.
- `tools/seed/team_tournament.sql` – dopisuje 5 pełnych drużyn 3-osobowych do najnowszego otwartego
  turnieju drużynowego. Konta: e-mail `seed-<nick>@example.invalid`, hasło `DruzynyTest2026`
  (np. `seed-borvin@example.invalid`, kapitan Stalowej Straży).
- `tools/seed/round_results.sql` – wpisuje losowe zatwierdzone wyniki bieżącej rundy wskazanego turnieju
  (ID turnieju na górze pliku).
- Uruchamianie (PowerShell): `Get-Content tools/seed/<plik>.sql | docker compose exec -T postgres psql -U skirmish -d skirmish`.
  W Git Bash: `docker compose exec -T postgres psql -U skirmish -d skirmish < tools/seed/<plik>.sql`.
- `tools/seed/demo_meta.sql` – **dane DEMO do raportów wydawcy**: 48 graczy (PL/PT/ES/DE), 18 zakończonych
  turniejów i ~420 gier własnych (styczeń–wrzesień 2026) z ukrytymi efektami balansu do pokazania w panelu.
  Konto wydawcy: `demo-wydawca@example.invalid` / `DruzynyTest2026`. Wszystko oznaczone `[DEMO]`;
  usuwanie: `tools/seed/demo_meta_remove.sql`. Generator i opis efektów: `tools/seed/make_demo_meta.py`.

## 6a. Raporty dla wydawcy (/admin/reports)

- Dostęp: role `ADMIN` i `PUBLISHER` (tylko odczyt raportów, `GET /api/admin/reports/**`). Rolę nadaje się w bazie:
  `INSERT INTO user_roles (user_id, role) SELECT id, 'PUBLISHER' FROM users WHERE email = '…';` – potem ponowne logowanie.
- Backend: pakiet `analytics` – `AnalyticsService` buduje fakty (jedna strona jednej gry: frakcja, postacie,
  przedmioty, misja, ELO obu graczy sprzed gry), `MetaStats` liczy raport (czysta Java, testy `MetaStatsTest`).
- Metodologia: gry lustrzane poza wynikiem frakcji, 95% przedział Wilsona, wynik oczekiwany z ELO
  (`Elo.preGame`), wiersze z < 5 graczami ukryte (prywatność), < 20 gier = „za mało danych”.
- Przedmioty: popularność, wynik z/bez i ponad ELO, wykres koszt a efekt, „martwe” przedmioty (< 2% rozpisek),
  najczęstszy nosiciel (≥ 80% = efekt nieoddzielny od postaci), udział lidera i kosztu obniżonego; obciążenie
  sprzętem (lekki 0–1 / średni 2–3 / ciężki 4+ przedmiotów, udział punktów na przedmioty).
- Przebieg gry (tylko gry turniejowe w trybie szczegółowym): od której tury zwycięzca prowadzi do końca, comebacki
  (zwycięzca przegrywał po połowie gry), PZ ze scenariusza i schematów w turach i per frakcja; schematy:
  jak często wylosowane / zatrzymane, PZ ze schematów i wynik gier, w których je zatrzymano.
- Porównanie przed / po dacie (np. errata): dwa zapytania z tymi samymi filtrami, zmiana wyniku frakcji, postaci
  i przedmiotów z testem dwóch proporcji (95%) – liczone w przeglądarce (`components/reports/comparison.tsx`).
- Frontend: `app/admin/reports`, wykresy w `components/reports`, CSV generowany w przeglądarce (`lib/reports.ts`).

## 6b. Program oficjalny: sezony i oficjalne turnieje

- Wydawca (`PUBLISHER`) lub admin oznacza turnieje jako oficjalne (`/admin/seasons`, zapis w dzienniku zmian)
  i zakłada sezony (migracja V14: `tournaments.official*`, tabela `seasons`).
- Ranking sezonu (`/seasons`, publiczny): zakończone, oficjalne, indywidualne turnieje z okresu sezonu; punkty za
  miejsce = punkty za wygranie w danej randze × (gracze − miejsce + 1) / gracze; liczy się N najlepszych wyników
  (`SeasonScoring`, testy `SeasonScoringTest`). Do tego lista aktywnych organizatorów (Guildmasterzy).
- Plakietka „Oficjalny” na kartach i stronach turniejów. Menu poziome od szerokości `xl`, niżej menu rozwijane.

## 6c. Kalendarz

- `/calendar`: turnieje miesiąc po miesiącu (filtr kraju i „tylko oficjalne”), link z listy turniejów.
- iCalendar: `/api/tournaments/{id}/calendar.ics` (przycisk „Dodaj do kalendarza” na stronie turnieju) i
  subskrypcja `/api/calendar.ics?country=PL&official=true` (ostatni miesiąc + rok naprzód, `webcal://`).
  Generator `calendar/Ics` (RFC 5545: escapowanie, zawijanie linii, UTC), test `IcsTest`.

## 6d. Powiadomienia push (Web Push)

- Każde powiadomienie w aplikacji (`NotificationService.notify`) trafia też jako push na urządzenia użytkownika,
  po zatwierdzeniu transakcji, w tle. Włączanie: strona konta („Powiadomienia push”); wylogowanie wyrejestrowuje
  urządzenie. Działa w buildzie produkcyjnym (service worker); iOS tylko w aplikacji dodanej do ekranu.
- Backend `push/`: szyfrowanie RFC 8291 i VAPID RFC 8292 na samym JDK (`WebPushCrypto`, test na wektorze z RFC),
  sprawdzanie punktu na krzywej, tylko endpointy znanych usług push (Google, Mozilla, Apple, Microsoft – bez SSRF),
  max 10 urządzeń na konto, 404/410 kasuje subskrypcję. Klucze VAPID: z env albo generowane raz do tabeli
  `push_keys` (V15). Endpointów nie logujemy (to sekrety).
- Tekst powiadomienia składa service worker z tłumaczeń aplikacji (`/notification-texts`, mini-ICU w `sw.js`).

## 6e. Profil: bilans z przeciwnikiem i odznaki

- Profil gracza: „Twój bilans z X” (dla zalogowanego, `GET /api/players/{id}/versus/{opponentId}`, publiczne),
  najczęstsi przeciwnicy (top 5) i 12 odznak z postępem (`profile/Badges`, liczone z gier, ELO sprzed gry
  i turniejów – nic nie jest zapisywane; testy `BadgesTest`).

## 6f. Format rozpisek Roster (Competitive Play – Season 2)

- Ustawienie turnieju `listFormat`: `CLASSIC` (jak dotąd: jedna rozpiska z liderem) albo `ROSTER`
  (domyślnie roster 125 pkt, drużyna 85 pkt; `PARTY_LIMIT_OVER_ROSTER`, gdy drużyna > roster). Opcja
  `hiddenRosters` ukrywa rostery do końca turnieju. Migracja `V16__roster_format.sql`.
- W trybie Roster rozpiska ze zgłoszenia jest rosterem: bez lidera i bez INT (`ROSTER_HAS_NO_LEADER`).
- Przed każdą grą gracz wybiera drużynę z rosteru (`PartyService`, `GET/PUT /api/tournaments/{id}/matches/{matchId}/party`,
  reguły w `PartyRules`): ≤ limitu drużyny, dokładnie jeden lider, INT lidera. Edycja do zgłoszenia wyniku
  lub losowania scheme (organizator – do potwierdzenia). Działa offline (kolejka `party:{matchId}`).
- Ukryta informacja: drużynę widzi właściciel i organizator; przeciwnik dopiero po potwierdzeniu wyniku
  (albo zakończeniu rundy).
- Losowanie scheme bierze INT lidera drużyny (`PARTY_REQUIRED`, gdy drużyny brak).
- Statystyki liczą wystawioną drużynę zamiast rosteru; w raportach sekcja „Roster a wystawiona drużyna”
  (`rosterUsage`: jak często postać z rosteru wychodzi na stół, przeciw komu najczęściej/najrzadziej, od 5 gier).
- Demo: turnieje od 1.07.2026 są w formacie Roster; Paladyn Zakonu zostaje w domu przeciw Oni (~14% wystawień).
- Nieuruchomione u mnie: `RosterFlowIntegrationTest` i całe `./gradlew test`, UI w przeglądarce.

## 6g. Moje rozpiski i gry własne runda po rundzie

- **Moje rozpiski** (`/lists`, API `/api/army-lists`, pakiet `armylist`, migracja `V17`): numer gracza (#1, #2…),
  nazwa, Classic/Roster, frakcja, punkty liczone z aktualnych kosztów (znaczek „koszty się zmieniły” po erracie).
  Te same reguły co rozpiska turniejowa (`WarbandService.validateList`), bez limitu punktów. Duplikuj,
  „zrób roster” (kopia bez lidera), usuń. Prywatne – tylko właściciel widzi swoje.
- **Kopia, nie odnośnik:** wybór rozpiski przy zapisie na turniej (edytor rozpiski turniejowej) lub w grze
  własnej kopiuje ją. Raporty i meta czytają kopie, więc edycja zapisanej rozpiski nie zmienia historii.
  `warbands.source_list_id` pamięta tylko pochodzenie (ON DELETE SET NULL): edytor pokazuje „kopia #3”,
  „zmieniona względem oryginału”, przyciski „Zaktualizuj też #3” / „Zapisz jako nową”.
- **Gry własne runda po rundzie:** `POST /api/games/live` (status `IN_PROGRESS`), `/games/{id}` – ta sama tabela tur
  co w turnieju (`components/game/turn-grid.tsx`), oboje gracze wpisują punkty obu stron, na żywo i offline.
  „Zakończ grę” zgłasza sumę (status `PENDING`), drugi gracz potwierdza; „Wróć do gry” (reopen) przed
  potwierdzeniem; „Porzuć grę” w trakcie. Dalej można też wpisać od razu wynik końcowy. Max 5 gier w trakcie.
  Potwierdza zawsze gracz, który nie zgłosił wyniku (wcześniej: zawsze gracz B).
- **ELO:** gry własne liczą się do ELO (i ligi) dopiero po potwierdzeniu – gry w trakcie i czekające nie.
  Punkty tur gier własnych trafiają do statystyk przebiegu gry w raportach.
- Sprawdzone u mnie: kompilacja backendu, migracja V17 na Postgresie, logika serwisów (harness na prawdziwym
  kodzie, repozytoria w pamięci), tsc/eslint, parytet PL/EN. Nieuruchomione: `ArmyListAndLiveGameIntegrationTest`
  i całe `./gradlew test`, UI w przeglądarce.

## 6h. Gra online (stół) – Etapy 0–3

Pełny opis: `docs/online-play.md`. W skrócie:

- Partie 1v1 w przeglądarce (`/tables`): stół z mapy i rozpiski, przeciwnik dołącza jednorazowym linkiem.
  Serwer pilnuje ruchu (Walk/Run z efektywnego SPD, cała trasa, teren, wrogowie), rzuca k20 (wiele kości),
  liczy AP (Upkeep = STA), HP (Incapacitated/Dead), stany zmieniające statystyki i cofanie (tylko aktywny gracz,
  w swojej turze, nigdy po rzucie kośćmi). Linia wzroku 180° z podświetleniem w przeglądarce.
- Backend `table/` (geo, rules, engine, library, play), migracja `V18__online_table.sql`, profile modeli
  `content/eldfall-profiles.json` (`tools/make_profiles.py`). SSE przez `LiveEventService.openTable`.
- Mapy: admin wgrywa tła (z obszarami wody/lasu) i elementy terenu (ściany z grubością, przeszkody, obszary)
  w `/admin/table`; gracze układają mapy w `/maps` (prywatne/publiczne), admin publikuje oficjalne.
- Geometria ma bliźniaka w TS (`frontend/src/lib/table`); zgodność pilnuje `GeometryParityTest` na wektorach
  z `make-vectors.ts`. Testy TS: `npm run test:table`.
- Etap 3: scenariusz przy zakładaniu stołu, losowanie scheme kośćmi serwera, żetony, tabela PZ, szablony AoE
  z podglądem trafionych i LoS, osłona, Awareness, linijka, koniec gry za zgodą i zgłoszenie jako gra własna
  (`POST /api/tables/{id}/report`).
- Tryb mierzenia (Assisted/Standard/Realism) wybierany przy zakładaniu stołu; sędzia (link jednorazowy, poprawia
  wszystkie figurki, cofa dowolne kroki) i obserwatorzy (opcja założyciela, tylko podgląd), tabela `table_watchers`.
- Nieuruchomione u mnie: `TableIntegrationTest` (Testcontainers), `next build`, UI w przeglądarce, V18 na Postgresie.

## 6i. Drugi system gry: Bolt Action (listopad 2026)

- **Przełącznik systemu** pod logo (`components/game-system-switcher.tsx`): ciasteczko `WB_SYSTEM`
  (`ELDFALL` / `BOLT_ACTION`), czytane w `app/layout.tsx` (motyw bez mignięcia), kontekst `useGameSystem()`.
  Listy turniejów, lig, ranking, kalendarz i profil gracza filtrują po systemie (`?system=`).
- **Motyw Bolt Action** „Modern Wargame”: jasny (pergamin `#f4f2ea`, szałwia `#7d8b6c`, zieleń `#34483c`,
  terakota `#c0825f`) – `:root[data-system="bolt-action"]` w `globals.css`; html bez klasy `dark`.
  Eldfall bez zmian. Nagłówek/stopka używają `--chrome`.
- **Bez modułów informacyjnych** w Bolt Action: scenariusze, sezony, gry własne, Moje rozpiski, stoły online,
  raporty wydawcy (menu je chowa, przełączenie z takiej strony przenosi na /tournaments). Brak turniejów
  drużynowych i formatu Roster (`BOLT_ACTION_NO_TEAMS`, `BOLT_ACTION_NO_ROSTER`), brak trybu tura po turze
  i losowania scheme (`TournamentGuard.requireEldfall` → `NOT_AVAILABLE_FOR_GAME_SYSTEM`).
- **Wynik meczu** tylko na koniec gry. Organizator wybiera: jeden slot punktów albo dwa (scenariusz + cele
  dodatkowe), każdy z opcjonalnym limitem (`SCORE_OVER_LIMIT`, `SECONDARY_OVER_LIMIT`, `SECONDARY_REQUIRED`).
  O wyniku decyduje suma punktów scenariusza, przy remisie cele dodatkowe (`TournamentSettings.outcome`).
  Punkty turniejowe W/D/L ustawia organizator. **Tabela BA:** punkty turniejowe (minus kary) → punkty scenariusza
  → cele dodatkowe (`Standings.order`, `pointsFirst()`). Eldfall bez zmian. Testy: `BoltActionScoringTest`.
- **Rozpiski BA** (pakiet `boltaction`, `/api/tournaments/{id}/ba-lists`): nacja (lista w `BoltAction.NATIONS`),
  deklarowane punkty / kości rozkazów / plutony (limity organizatora: `pointsLimit`, `maxOrderDice`,
  `maxPlatoons`), tekst (do 20 000 znaków) i/lub PDF (do 5 MB, rozpoznawany po sygnaturze `%PDF-`, pobierany
  jako załącznik z `nosniff` i CSP `sandbox`; bajty w osobnej tabeli `ba_list_pdfs`). Statusy jak w Eldfall
  (zatwierdzona / do poprawy). Widoczność dla innych graczy: po 1. parowaniach / po terminie / zawsze / ukryte
  (`listVisibility`). Strony `/tournaments/{id}/warband` i `/warbands/{userId}` wybierają edytor po systemie.
- **Zatwierdzanie zgłoszeń** (`requireApproval`, oba systemy): zapis trafia na listę oczekujących, organizator
  klika „Zatwierdź” (PATCH participant `status: REGISTERED`, `TOURNAMENT_FULL` przy braku miejsc) lub cofa
  przed 1. rundą. Opłata i status rozpiski – jak dotąd.
- **ELO osobno dla każdego systemu** (`RatingService.games(system)` / `ratings(system)`; bez argumentu = Eldfall,
  więc raporty i sezony liczą tylko Eldfall). Ligi mają `game_system` (stały od utworzenia), przyjmują tylko
  turnieje swojego systemu (`LEAGUE_GAME_SYSTEM_MISMATCH`); ligi BA liczą tylko turnieje (bez gier własnych).
  Program oficjalny (sezony, oficjalne turnieje) – tylko Eldfall.
- Migracja `V22__game_systems.sql`. Sprawdzone u mnie: składnia i spójność wywołań Javy (javac bez zależności),
  logika punktacji/tabeli/ELO na harnessie, `tsc --noEmit`, eslint, parytet PL/EN.
  **Nieuruchomione:** `./gradlew build` (testy JUnit i integracyjne), migracja V22 na Postgresie, `next build`,
  UI w przeglądarce.
- **Współorganizatorzy / sędziowie** (V23, tabela `tournament_organizers`): wybierani w formularzu turnieju
  wyszukiwarką graczy (do 10). Mają prawa twórcy (`Tournament.isManagedBy`), poza zmianą tej listy
  (`ORGANIZERS_OWNER_ONLY`). Dostają powiadomienia o zapisach, rozpiskach, sporach, wezwaniach sędziego i końcu
  czasu. Na stronie turnieju wiersz „Organizator/sędzia” z linkami do profili; w Uczestnikach widać miejscowość.
  Pola wpisowego usunięte z formularza (opłaty w opisie, „Opłacone” zostaje w panelu).
- **Turniej testowy** (V25: `tournaments.test`, `users.dummy`): zaznaczany tylko przy tworzeniu. Widzą go wyłącznie
  organizatorzy i dodani uczestnicy (`TournamentGuard.canSee`) – nawet po „publikacji”; brak go na listach, w kalendarzu,
  sezonach, ligach (`TEST_TOURNAMENT_NOT_COUNTED`), ELO (zapytanie `playedGames` pomija `t.test`) i statystykach profilu.
  Zapis otwarty jest wyłączony (`TEST_TOURNAMENT_INVITE_ONLY`) – organizator dodaje testerów po nicku albo graczy
  „Dummy N · abc123” (`POST /api/tournaments/{id}/dummies`, 1–64 naraz, konta bez logowania, poza wyszukiwarką graczy
  i resetem hasła). Wyniki wszystkich gier organizator wpisuje przy meczach jak zwykle.
- **Stół online na silniku gry** (V26: `game_tables.engine`, `scheme_hands`, `game_summary`, frakcje stron): stoły
  **standardowe** grają pełną mechaniką gry Eldfall Table. Silnik (TypeScript, bez zależności) leży w
  `frontend/src/lib/eld/` – jedno źródło dla przeglądarki i dla usługi `rules/` (Node ≥ 22.18, natywne usuwanie typów,
  bez builda; `cd rules; npm start` / `npm test`). Backend (`table/play`: `RulesClient`, `GameEngine`,
  `TableGameService`, `TableGameController`) autoryzuje, szereguje komendy, zapisuje zdarzenia w `table_events`,
  trzyma karty Scheme po stronie serwera i wysyła podpowiedź SSE; przeglądarka pobiera zdarzenia
  (`GET /api/tables/{id}/game?after=N`) i składa stan tym samym `apply`. Panel: `components/table/game/*`
  (`TableSwitch` wybiera panel wg `GET /api/tables/{id}/engine`). Rozpiski biorą się z „Moich rozpisek”
  (`rules/mapping.ts` dopasowuje modele i przedmioty po nazwie). Gra swobodna i stoły założone wcześniej zostają na
  pierwszym silniku (Java). `TABLE_ENGINE=LEGACY` wyłącza nowy silnik dla nowych stołów. Szczegóły:
  `docs/online-play.md` §10, `rules/README.md`.
  **Nieuruchomione:** `./gradlew build` (w tym `TableGameIntegrationTest` – wymaga `rules` na :8090), migracja V26 na
  Postgresie, `next build`, obraz Dockera `rules`, rozgrywka w przeglądarce.

- **Stoły 3D** (19.11.2026, V27: `game_tables.view_mode`, `game_map`): przy zakładaniu stołu standardowego wybór 2D / 3D;
  stół 3D gra na gotowej mapie gry (`lib/eld/maps.ts`) i jest rysowany sceną `frontend/src/lib/eld3d/` (port sceny gry,
  three.js 0.170 – nowa zależność: **`npm install` we `frontend/` i commit `package-lock.json`**, inaczej `npm ci`
  w Dockerze się nie powiedzie). Modele i podłoża: `frontend/public/terrain3d/` (270 MB, poza repozytorium – decyzja
  w `docs/terrain3d.md`). Startowa biblioteka 2D: `tools/seed/table_library.ts`. Opis: `docs/online-play.md` §10.
  Sprawdzone: `tsc --noEmit`, `eslint src`, `rules/` 82 testy, parytet PL/EN. **Nieuruchomione:** `./gradlew build`
  (Java pisana bez kompilatora), V27 na Postgresie, `next build`, widok 3D w przeglądarce, skrypt biblioteki z `--apply`.

- **Ukryte informacje po stronie serwera** (19.11.2026, V28: `table_events.payload_a/_b/_public`): figurki rozstawione
  jako Shrouded docierają do przeciwnika i obserwatorów jako żetony bez danych; opis w `docs/online-play.md` §10.
  Do tego: figurki o tej samej nazwie po obu stronach noszą w nazwie właściciela (`ownerNames`), okno kości dzieli się
  na połowy graczy, stół 3D można oglądać także w 2D (wybór gracza). Sprawdzone: `rules/` 84 testy, `tsc`, `eslint`.
  **Nieuruchomione:** Java (V28, `TableEventStore.Viewer`, `GameEngine.store`), widok w przeglądarce.

- **Mapy gry i kreator admina** (20.11.2026, V29: `game_maps`): mapy 3D układa tylko admin w `/admin/maps3d`; każda mapa
  gry jest parą 3D / 2D (stół 2D na tej samej mapie z góry). Gracze nie mają kreatora 3D; biblioteka i mapy 2D bez zmian.
  Opis: `docs/online-play.md` §10. Sprawdzone: `rules/` 85 testów, `tsc`, `eslint`. **Nieuruchomione:** Java
  (`GameMapStore`, `GameMapController`, zmiany w `TableService.create`), V29, kreator w przeglądarce.

## 6j. Punkty postaci i przedmiotów z panelu admina (/admin/costs, 30.11.2026)

- **Po co:** koszty zmienia się w sezonie bez wdrażania. Każda zmiana to errata (`army_errata`, migracja `V33`):
  **poprawka** wchodzi od razu, **errata z datą** czeka (`SCHEDULED`) i wchodzi sama (`ArmyErrataService.applyDue`,
  co minutę); do tego czasu można ją wycofać. Tylko rola `ADMIN` (`/api/admin/army/**`), zapis w dzienniku zmian.
- **Model:** aktualne koszty = `eldfall-armies.json` (Excel) + wszystkie errata `APPLIED` w kolejności wejścia
  w życie (`ArmyOverlay`, czysta funkcja). Zmiana to łatka (`ArmyChange`): punkty, koszt obniżony, limit, nazwa,
  frakcje, wycofanie z gry, nowa postać/przedmiot (kod z nazwy, jak w `import_units.py`). `ContentService.armies()`
  zwraca już wynik – reszta kodu (rozpiski, gry własne, raporty) czyta koszty jak dotąd.
- **Wycofane** pozycje znikają z list wyboru, ale zostają w `units`/`items`, żeby stare rozpiski i raporty miały nazwy.
- **Przeliczenie** (`WarbandRecheck`): gdy errata wchodzi w życie, rozpiski turniejów niezakończonych dostają nową
  sumę; te, które zmiana zepsuła (ponad limit, wycofana pozycja, nowy limit sztuk) → `NEEDS_FIX` + powiadomienia
  `LIST_FLAGGED_BY_ERRATA` (gracz) i `LISTS_FLAGGED_BY_ERRATA` (organizatorzy). Turnieje zakończone i anulowane,
  drużyny wybrane na mecz (`match_parties`) i rozpiski w grach własnych zostają bez zmian.
- **Excel dalej działa** jako baza: po `import_units.py` i wdrożeniu errata nakładają się na nowe dane, więc pozycja
  zmieniona w panelu zachowuje wartość z panelu.
- Nowa postać z panelu nie ma statystyk do gry online (plakietka w panelu) – dopisuje się je w `tools/make_profiles.py`.
- `/api/content/armies` ma teraz cache 1 minuta (było 1 h).
- Testy: `ArmyOverlayTest`. **Nieuruchomione u mnie:** kompilacja backendu i `./gradlew test` (brak JDK 21);
  frontend: `tsc --noEmit`, eslint i parytet PL/EN przechodzą. Panel nie był jeszcze klikany w przeglądarce.

## 6k. Zgłoszenia błędów i uwag (30.11.2026)

- **Dla kogo:** tylko zalogowani. Przycisk „Zgłoś błąd” w lewym dolnym rogu każdej strony
  (`components/feedback/feedback-button.tsx`, w `app/layout.tsx`), strona `/feedback` (moje zgłoszenia, link w stopce),
  panel `/admin/feedback` (tylko `ADMIN`). Formularz `/support` zostaje dla gości bez zmian.
- **Zgłoszenie** (`feedback_reports`, migracja `V34`, pakiet `feedback`): rodzaj wybiera zgłaszający
  (błąd / uwaga / pytanie / błąd w danych gry), moduł zgaduje serwer z adresu strony (`FeedbackReport.Area.ofPath`),
  wagę, status, notatkę wewnętrzną, odpowiedź, „duplikat #N” i „naprawione w wersji” ustawia admin. Numer z sekwencji.
- **Kontekst automatyczny** (JSON): ścieżka strony (bez query – mogą tam być tokeny), system gry, wersja, przeglądarka
  (z nagłówka żądania), rozmiar ekranu, język, ostatnie 10 błędów przeglądarki.
- **Zrzut ekranu:** opcjonalny, PNG/JPG/WebP do 4 MB (plik albo wklejenie ze schowka), osobna tabela
  `feedback_screenshots`, typ wykrywany z bajtów (`ImageCheck`), widzi go tylko admin; usuwany 180 dni po zamknięciu
  zgłoszenia. Dołączany drugim żądaniem (`PUT /api/feedback/{id}/screenshot`) przez autora, do 15 minut.
- **Powiadomienia:** `FEEDBACK_NEW` do adminów (+ mail na `supportInbox`), `FEEDBACK_UPDATED` do zgłaszającego przy
  zmianie statusu lub odpowiedzi. Limit: 10 zgłoszeń na godzinę na użytkownika.
- **Awarie automatyczne** (`client_errors`): `ErrorCapture` łapie `error`, `unhandledrejection` i błędy z granicy błędów
  strony (`app/error.tsx`), wysyła `POST /api/client-errors` (tylko zalogowani, max 5 na załadowanie strony, 30/h na
  użytkownika). Ten sam błąd (odcisk: treść + góra stosu bez id, liczb i hashy buildów) = jeden wiersz z licznikiem;
  naprawiony, który wróci, otwiera się ponownie; ignorowany zostaje ignorowany. Kasowane po 90 dniach bez wystąpień.
- Testy: `FeedbackRulesTest`. **Nieuruchomione u mnie:** kompilacja backendu i `./gradlew test` (brak JDK 21);
  frontend: `tsc --noEmit`, eslint, parytet PL/EN przechodzą. Nieklikane w przeglądarce – sprawdzić zwłaszcza, czy
  przycisk nie zasłania niczego na ekranie gry online (`fixed bottom-3 left-3 z-[60]`).

## 6l. Drużyny graczy (5.12.2026, migracje V32 i V35)

- Pakiet `club/`: `ClubStore` (JDBC), `ClubService` (zmiany – każda metoda sprawdza, kto pyta), `ClubPageService`
  (strona drużyny i osiągnięcia), `ClubController` (`/api/clubs`). Frontend: `/teams` (lista + moja drużyna),
  `/teams/{id}` (strona drużyny). To nie są drużyny turniejowe (`teams` / `team_members`).
- **Lista drużyn** – `GET /api/clubs/ranking?system=` (publiczne): drużyny założone i nazwy wpisane kiedyś ręcznie
  w profilu (`users.club` bez wiersza w `clubs`), liczba graczy, średnie ELO członków z rozegraną grą, liczba gier.
  Nazwę wpisaną ręcznie można założyć jako drużynę; gracze z tą nazwą w profilu dostają wtedy zaproszenie.
- **Rangi** – właściciel (`clubs.owner_id`, w UI „Lider”), `club_members.role`: `OFFICER` (zaprasza i rozpatruje
  prośby – `managed()`), `MEMBER`. `club_members.title` – dowolny tytuł (do 40 znaków), tylko ozdoba. Rangi i tytuły
  nadaje lider: `PUT /api/clubs/{id}/members/{userId}/role|title`. Przekazanie drużyny robi z dawnego lidera oficera.
- **Historia członkostwa** – `club_history` (kto, od kiedy, do kiedy); dopisywana przy dołączeniu, zamykana przy
  odejściu, znika z drużyną.
- **Strona drużyny** – `GET /api/clubs/{id}/page?system=` (publiczne, także bez logowania): członkowie z rangą,
  tytułem, ELO i liczbą gier; miejsce i średnie ELO drużyny; osiągnięcia.
- **Osiągnięcia** liczone w locie, bez tabel i bez ręcznego przyznawania, tylko z czasu członkostwa: `GAMES`, `WINS`,
  `TOURNAMENT_GAMES` (z `RatingService.games`), `PODIUMS` (miejsca 1–3 w zakończonych turniejach od 4 graczy),
  `TOGETHER` (turnieje z co najmniej 3 członkami), `VETERANS` (ELO ≥ 1600), `MEMBERS`, `YEARS`. Każde ma progi
  (`goals`) i listę graczy z udziałem; gracz, który odszedł, zostaje jako „były członek”.
- Świadomie bez: czatu / tablicy ogłoszeń, ręcznych odznak, prywatnych drużyn.
- **Niesprawdzone:** osiągnięcia na prawdziwych danych (lokalnie drużyna powstała dziś, więc wszystkie liczniki z gier
  są na zerze) i testy JUnit dla `club/` – nie ma ich.

## 6m. Sprzątanie niedokończonych gier online (5.12.2026, migracja V36)

- **Automatycznie:** `TableService.removeStale()` (codziennie 4:10) usuwa stoły, które nie są zakończone, nie należą do meczu
  turniejowego, nie mają zgłoszonego wyniku i od `STALE_DAYS = 14` dni nikt nic na nich nie zrobił (`updated_at`).
  Zdarzenia stołu znikają razem z nim (kaskada).
- **Ręcznie, za zgodą obu graczy:** `POST /api/tables/{id}/delete {agree}` → `{deleted}`. Gracz sam przy stole (solo, czeka na
  przeciwnika) usuwa od razu; przy dwóch graczach pierwszy proponuje (`delete_ok_a/b`, powiadomienie `TABLE_DELETE_ASKED`),
  drugi się zgadza i stół znika; propozycję można wycofać (`agree: false`). Propozycja nie odświeża `updated_at`.
- Nie da się usunąć gry zakończonej (`TABLE_FINISHED_NO_DELETE`) ani stołu meczu turniejowego (`TABLE_MATCH_NO_DELETE`);
  obcy dostaje 404. Sędzia i obserwatorzy nie mają tu głosu.
- UI: przyciski w wierszu listy „Moje stoły” (`tables-home.tsx`) + informacja o 14 dniach.
- Sprawdzone lokalnie w przeglądarce: usunięcie solo, propozycja + zgoda drugiego gracza, 404 dla obcego, 409 dla zakończonej.
  **Nie sprawdzone:** samo zadanie nocne (nie było stołu starszego niż 14 dni) – brak testu integracyjnego.

## 7. Dokumentacja w repo

- `docs/game-content-model.md` – model treści gry (frakcje, postacie, scheme, scenariusze).
- `docs/pairing.md` – algorytm Swiss.
- `docs/formats-leagues.md` – eliminacje, round robin, top cut, ligi, ELO, profile, gry własne.
- `docs/teams-timer-notifications.md` – drużyny, zegar rundy, powiadomienia, wezwanie sędziego.
- `docs/offline-live.md` – odświeżanie na żywo (SSE), service worker, kolejka zmian offline, test ręczny.
- `docs/terrain3d.md` – zasoby stołu 3D i startowa biblioteka 2D.
- `docs/online-play.md` – gra online: zasady w silniku, mapy i teren, API, bezpieczeństwo, plan.
- Dawny „plan działania” był w Claude Docs na poprzednim koncie – na nowym koncie jest niedostępny;
  jego aktualna treść jest w tym pliku.

## 8. Co dalej (kolejność proponowana)

Zrobione 28.09: **porządki w repo** (repo `github.com/Mc-Beton/SkirmishTracker`, pliki z kropką, CI),
**testy turnieju drużynowego** (Filip), **zmiana nazwy na WarBracket** (pakiet Java `com.skirmishchronicle`
i baza `skirmish` bez zmian) oraz **PWA offline + odświeżanie na żywo** (`docs/offline-live.md`).
Do sprawdzenia u Filipa: `.\gradlew.bat build` z nowymi testami (`LiveEventServiceTest`,
`GameFlowIntegrationTest.liveStreamIsPublicAndStaysOpen`) i test ręczny offline z `docs/offline-live.md`.

1. **Wydruki:** karty parowań, karty wyników na stoły, tabela końcowa w PDF.
2. **Start publiczny:** wdrożenie (serwer, domena, HTTPS, backupy bazy, monitoring), polityka prywatności
   i regulamin (RODO, usuwanie konta), przegląd bezpieczeństwa / pentest. Przy kilku instancjach backendu
   rejestr połączeń SSE trzeba przenieść na brokera (patrz `docs/offline-live.md`).
3. **Konta:** 2FA (TOTP), sprawdzanie haseł w HIBP.
4. **Treści:** mapy scenariuszy, wzmocnienia Oni/Goblinów/AG (jeśli istnieją – brak w Excelu), INT postaci
   z danych zamiast ręcznego wpisywania.
5. **Poprawki Season 2:** bye = 3 TP + 4 VP, dogrywka Strength of Schedule, dyskwalifikacja = 3 TP + 8 VP
   dla przeciwnika, zegar 80 min i push „ostatnia runda”, Oni Marauder 25 → 24 pkt, nowe scheme Monster/AG
   (potrzebny dokument „Competitive Quests – Season 2”), daty sezonu demo 1.07.2026–1.07.2027.

6. **Stół online 20.11.2026 – klasy, przedmioty, ulepszenia:** silnik stosuje sam zdolności klas (Soldier w pełnym
   zakresie, Ranger, Mage, Rogue, Berserker, Warrior…), Throwing i ilości przedmiotów, wszystkie karty ulepszeń
   poza Pouch (+2 Inventory) oraz Friendly Fire. Opis: `docs/online-play.md` §10 „Klasy, przedmioty i karty
   ulepszeń”. Te same zmiany są w Eldfall Table (`D:\Apps\Eld\shared`). Kreator rozpisek ma limity ulepszeń
   (`ITEM_LIMIT`), First Aid 2 pkt i trzy brakujące karty Neutral. Java (limit) nie była kompilowana – sprawdzi
   to `./gradlew build`.

## 9. Otwarte pytania do Filipa

- Czy ustawienie „potwierdzam wynik przeciwnika” ma obejmować też gry własne?
- Czy pasek statusu i box „Wezwania sędziego” w panelu organizatora też mają się zwijać
  (teraz celowo zostają rozwinięte)?
- Hosting produkcyjny: gdzie (VPS, chmura) i jaka domena?
