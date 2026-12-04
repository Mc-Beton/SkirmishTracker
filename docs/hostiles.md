# Hostile – plan (stan na 4.12.2026)

Hostile to figurki prowadzone przez stół wg kart Behavior (podręcznik s. 43–46). Potrzebne w misjach Season 2:
**Supply Run** (po jednym Tier III przy każdym stosie Resources) i **Toxic Infestation** (Avatar – Tier III na środku od 2. rundy).

## Co już jest

- `frontend/src/lib/eld/hostiles.ts` – pięć kart stworów przepisanych jako dane (Water Elemental III, Earth Elemental III,
  Colossus IV, Gargoyle I, Golem II): Target Priority, kroki Movement / Action / Reaction, zasady stałe.
  Test w `rules/tests` pilnuje, że każda karta ma swój profil, Tier i bronie.
- **Tier III = Water Elemental albo Earth Elemental** – tylko te dwa stwory Tier III mają kartę; stół ma losować między nimi.
- Misje liczą się już same, ale bez Hostile (strażników i Avatara nie ma na stole).

## Dlaczego to osobny etap

Silnik zna dwie strony (`Side = 0 | 1`). Próba: `Model.side: Side | 2` daje 127 błędów kompilacji
(engine.ts 94, game-table 10, game-board 5, model-card 4, game-logic 4, figures 4, scene 3, combat 2, board-3d 1) –
każde to miejsce, które indeksuje dane stroną gracza (Scheme'y, PZ, morale, półki, kolory) i musi zdecydować, co robi z Hostile.
To jest właściwa droga (kompilator wskazuje wszystkie miejsca), ale trzeba ją przejść w całości naraz.

## Kolejność prac

1. **Trzecia strona.** `Model.side: Side | 2`, przejście przez 127 miejsc: Hostile jest wrogiem obu graczy, nie ma Scheme'ów,
   PZ, półki ani Broken Morale, nie liczy się do Stronger Presence; blokuje ruch i LoS, jest celem ataków i szablonów.
2. **Wejście na stół.** Zdarzenie `HOSTILE_ADDED` (profil wylosowany kością serwera przy `GAME_STARTED` – Supply Run;
   na początku 2. rundy i w fazie strategicznej, gdy Avatara nie ma – Toxic Infestation). Avatar: Survival (Toxic),
   +1 Mana dla figurki, która zrani go z 6″, 1 PZ za pokonanie.
3. **Tura Hostile** po turach obu graczy: kolejność wg Tier, potem Morale; AP Hostile odnawiają się w każdym Upkeep,
   a gracze dostają AP na początku tury Hostile. Aktywacja idzie zwykłą sekwencją (`MODEL_ACTIVATED` → ruch → reakcje
   graczy → akcja), tylko decyzje podejmuje karta: `hostileMove(state, card)` i `hostileAction(state, card)`.
   Stół robi krok ruchu, czeka na reakcje obu graczy (przycisk „bez reakcji”), potem deklaruje akcję i idzie okno kości.
4. **Reakcje Hostile** w turach graczy: po kroku akcji aktywnego gracza, przed rozstrzygnięciem, stół dopisuje reakcję
   wg sekcji REACTIVE (cel: zawsze aktywowana figurka).
5. **Zasady misji:** Supply Run – aktywuje się tylko, gdy figurka gracza jest w 16″ od jego stosu; wraca na miejsce
   w End Phase, gdy nie jest Engaged i stoi 16″ lub dalej; atakowany z ponad 16″ robi Dodge w miejscu; nosiciel Resources
   jest jego Target Priority.
6. **Widok:** trzeci kolor, karta Hostile (bez przycisków akcji), wpisy w dzienniku, komunikat „Tura Hostile”.

## Do ustalenia przy pracy

- *Rooting Embrace* (reakcja Earth Elementala) nie ma jeszcze zasad w silniku – trzeba ją dopisać z karty czaru.
- „Use Regeneration when able” – Regeneration działa już w fazie strategicznej właściciela; dla Hostile: w każdym Upkeep.
- Water Elemental: „gdy jest celem ataku, przesuwa się 2″ w stronę najbliższego wroga” – przed rzutami czy po nich
  (karta tego nie mówi; proponuję: po deklaracji ataku, przed kośćmi).
- Środowisko Toxic (2″ wokół pnącza) – silnik nie ma jeszcze żadnego środowiska Toxic.
