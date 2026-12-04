# Hostile – figurki prowadzone przez stół (stan na 5.12.2026)

Hostile to figurki prowadzone przez stół wg kart Behavior (podręcznik s. 43–46). Występują w misjach Season 2:
**Supply Run** (po jednym Tier III przy każdym stosie Resources) i **Toxic Infestation** (Avatar – Tier III na środku od 2. rundy).

## Jak to działa

- **Trzecia strona.** `Model.side: Side | 2` (`HOSTILE = 2`). Hostile jest wrogiem obu graczy, nie ma Scheme'ów, PZ, półki
  ani Broken Morale; blokuje ruch i LoS, jest celem ataków i szablonów. Gracz nie może nim sterować (`may()` przepuszcza
  tylko stół – `Actor.table`), ale ręczne korekty (Free move, rany, stany) działają jak dla każdej figurki.
- **Karty** – `frontend/src/lib/eld/hostiles.ts`: pięć kart jako dane (Water Elemental III, Earth Elemental III, Colossus IV,
  Gargoyle I, Golem II) i funkcje, które je czytają: `hostileMove`, `hostileAction`, `hostileReaction`, `hostileAwake`.
  **Tier III = Water Elemental albo Earth Elemental** (tylko te mają kartę) – losuje kość serwera.
- **Wejście na stół.** Supply Run: przy `START_GAME` strażnik w kontakcie z każdym stosem, po zewnętrznej stronie
  (`Model.guard = { marker, home }`). Toxic Infestation: Avatar (`Model.avatar`) na środku na początku tury od 2. rundy,
  gdy żadnego nie ma; pokonany znika ze stołu i wraca z następną turą.
- **Tura Hostile** – po turach obu graczy w rundzie (`HOSTILE_TURN_STARTED`, stan `state.hostile = { wait, next, round }`).
  Wszyscy dostają AP (Hostile, by działać; gracze, by reagować). Kolejność: najniższy Tier, potem najwyższe Morale.
  Każda aktywacja: stół robi krok ruchu z karty i czeka (`HOSTILE_WAITING`) na graczy, którzy mają czym zareagować;
  gracze deklarują Reakcje jak zwykle i wysyłają `HOSTILE_GO` („Dalej”). Gdy obaj są gotowi, stół wykonuje Akcję z karty,
  kości rzuca serwer, a potem idzie następna aktywacja. Po ostatniej: `HOSTILE_TURN_ENDED` i zaczyna się kolejna runda.
  W turze Hostile gracze mogą tylko reagować, odpowiadać na pytania (Berserker itp.) i robić ręczne korekty – reszta
  komend zwraca `HOSTILE_TURN`.
- **Reakcje Hostile** w turach graczy: gdy gracz deklaruje Akcję, stół najpierw dopisuje Reakcje Hostile wg strony
  REACTIVE ich kart (`hostileReactions`), z zachowaniem zwykłych warunków reakcji (LoS / Awareness, AP).
- **Supply Run:** strażnik budzi się tylko, gdy figurka gracza jest w 16″ od jego stosu; atakowany z ponad 16″ od stosu
  robi tylko Dodge; w End Phase wraca na miejsce, gdy nie jest Engaged i stoi 16″ lub dalej od stosu.
- **Toxic Infestation:** zranienie Avatara z 6″ daje figurce 1 Many; pokonanie – 1 PZ (w limicie 10 PZ z misji).
- **Regeneration** – Hostile używa jej na początku swojej tury.
- **Decyzje w trakcie sekwencji** (Chain Attack, Berserker): Hostile zawsze korzysta; pytanie do gracza zatrzymuje turę
  Hostile, a po `DECIDE` stół gra dalej.
- **Widok:** trzeci kolor (fiolet), baner i znacznik „Tura Hostile”, przycisk „Dalej (koniec reakcji)”, karta Hostile
  bez przycisków akcji.

## Rozszerzenia (5.12.2026)

- **Ruch omijający teren** – `approach()` w `hostiles.ts`: gdy prosta droga jest zablokowana, szuka najkrótszej drogi
  po siatce 0,5″ (A*), ścina rogi tam, gdzie przejście jest wolne, i idzie nią tyle, ile ma ruchu; ostatni odcinek kończy
  w kontakcie z celem. Dotyczy ruchu z karty i ruchu po Dodge.
- **Dodge z ruchem** – po Dodge (w reakcji albo jako własna Akcja) Hostile przesuwa się o połowę SPD (w górę) tak, jak
  mówi karta: w stronę atakującego albo najbliższego wroga. Strażnik atakowany z ponad 16″ od stosu zostaje w miejscu.
- **Water Elemental** – gdy jest celem ataku, po deklaracji, a przed kośćmi, przesuwa się 2″ w stronę najbliższego wroga.
  Jeśli przez ten krok atak przestałby być możliwy, zostaje w miejscu i atak idzie tak, jak go zadeklarowano.
- **Rooting Embrace** (Earth Elemental, reakcja): gdy nie jest Engaged, ma w Awareness więcej niż jednego wroga i żaden
  z nich nie jest Immobilized – rzut INT osobno na każdego wroga w Awareness, trafiony jest Immobilized. Czar nie kosztuje
  Many (Spellbook); stół rozstrzyga go od razu, bez konfrontacji z Akcją gracza.
- **Okno kości** – gdy Akcja Hostile wymaga rzutu reagującej figurki gracza, stół deklaruje Akcję (`ROLL_PENDING` z
  `table: true`) i czeka, aż ten gracz kliknie rzut; może wcześniej poprawić modyfikatory. W grze solo kości lecą od razu.
- **Mniej klikania** – `HOSTILE_GO { pass: true }`: gracz nie reaguje już do końca tury Hostile i stół na niego nie czeka.
  Stół czeka tylko na graczy, których figurka z AP spełnia warunki reakcji na aktywowanego Hostile.
- **Zamiar** – `hostileIntent(state)`: co aktywowany Hostile zrobi wg karty (broń i cel); widać to w pasku statusu.
- **Środowisko Toxic** (Toxic Infestation) – `inToxic()`: figurka w 2″ od pnącza rzuca T w swojej fazie strategicznej,
  porażka to 1 rana. Nie dotyczy Survival (Toxic), Elementali i Constructów.

## Uproszczenia tej wersji

- Hostile nie wspina się ani nie skacze, ale chodzi po terenie nie wyższym niż 1″ (`HOSTILE_STEP`) i staje na nim;
  wyższy teren obchodzi.
- Po ostatniej rundzie nie ma tury Hostile – gra kończy się z turą drugiego gracza (decyzja z 5.12.2026).
- Rooting Embrace bez konfrontacji z Akcją gracza (patrz wyżej).
- Colossus, Gargoyle i Golem mają karty, ale żadna misja ich jeszcze nie wystawia.

## Testy

`rules/tests/rules.test.ts`: karty (profil, Tier, bronie), strażnicy Supply Run (wystawienie, tura Hostile, czekanie na
obu graczy, reakcja gracza, okno kości, blokada komend), sen / reakcja wg karty / powrót na miejsce, Avatar (wejście, Mana, PZ,
powrót), „bez reakcji do końca tury”, droga wokół ściany, Water Elemental (2″ i ruch po Dodge), Rooting Embrace, Toxic.
