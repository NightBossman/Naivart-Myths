# HACZYKI

Pułapki kodu gry i procesu produkcji, które już kogoś ugryzły, opisane od strony objawu: widzisz coś dziwnego, szukasz tutaj przyczyny.

**Jak czytać:** na początku etapu wyszukaj wpisy z obszarem, którego dotyczy etap (np. `[Svelte]`, `[dźwięk]`). Nie czytasz całego pliku.

**Jak dopisywać:** nowy wpis dostaje kolejny numer `HAK-NNN`, obszar w nawiasach i pola: objaw, przyczyna, rozwiązanie, a dla pułapek odkrytych w trakcie budowy także czwarte, „Odkryto", z identyfikatorem etapu i miejscem w kodzie. W kodzie, przy miejscu, którego dotyczy, zostawiasz jednolinijkowy komentarz z numerem (np. „Kolejność celowa, patrz HAK-009"). Numery nigdy się nie zmieniają. Zdublowany wpis zamienia się w odsyłacz do drugiego, a nie znika. Pułapki narzędzi, środowiska, gita i CI też tu trafiają, z obszarem `[warsztat]`.

Wpisy HAK-001 do HAK-024 są znane z góry: z poprzednich projektów właściciela. Kolejne dopisujesz Ty.

---

## HAK-001 [liczby] Liczby o rzędy wielkości za duże albo za małe
- **Objaw:** koszt opisany jako „kwintylion" jest w rzeczywistości trylionem.
- **Przyczyna:** polska nazwa wyprowadzona z angielskiej; polszczyzna stosuje długą skalę (angielski „billion" to miliard).
- **Rozwiązanie:** nazwy wyłącznie z jednej tabeli polskich nazw liczb w module tekstów, z długą skalą (10⁹ miliard, 10¹² bilion, 10¹⁵ biliard, 10¹⁸ trylion).


## HAK-002 [liczby] Licznik nagle zyskuje spację przy 10 000
- **Objaw:** 9999 wyświetla się bez spacji, a 10 000 ze spacją.
- **Przyczyna:** polska lokalizacja nie grupuje cyfr w liczbach czterocyfrowych (reguła CLDR, zgodna z polską normą).
- **Rozwiązanie:** to poprawne zachowanie, nie błąd. Formatowanie liczb wyłącznie przez `Intl.NumberFormat('pl')`.


## HAK-003 [polonizacja] Zła forma przy ułamkach i ludziach
- **Objaw:** „1,5 miliony", „3 żołnierze zwerbowali".
- **Przyczyna:** ułamek łączy się zawsze z dopełniaczem liczby pojedynczej; rzeczowniki męskoosobowe przy liczbach od 2 mają dopełniacz liczby mnogiej.
- **Rozwiązanie:** jedna funkcja wyboru formy (1 / 2–4 / 5+ / ułamek) według reguł polszczyzny, a przy ludziach formy bezosobowe („zwerbowano 3 żołnierzy").


## HAK-004 [polonizacja] Polskie litery na końcu listy alfabetycznej
- **Objaw:** „łucznik" za „żołnierzem".
- **Przyczyna:** zwykłe sortowanie porównuje kody znaków.
- **Rozwiązanie:** `Intl.Collator('pl')`.


## HAK-005 [WebGL] Grafika znika i nie wraca
- **Objaw:** pusta kanwa po aktualizacji sterowników, przełączeniu karty albo przy wielu panelach z grafiką.
- **Przyczyna:** utrata kontekstu WebGL albo przekroczenie limitu aktywnych kontekstów (w Chromium około szesnastu; najstarszy zostaje zabity).
- **Rozwiązanie:** obsługa `webglcontextlost` i `webglcontextrestored`, jeden albo kilka współdzielonych kontekstów.


## HAK-006 [czas] Gra stoi albo nadrabia skokiem po powrocie do karty
- **Objaw:** postęp nie rósł, gdy karta była w tle, albo nadrabia się dziwnie.
- **Przyczyna:** `requestAnimationFrame` w ukrytej karcie się zatrzymuje, a timery są dławione.
- **Rozwiązanie:** czas gry ze znaczników czasu, postęp nieobecności liczony w jednym miejscu.


## HAK-007 [ruch] Animacje szybsze na monitorze 144 Hz
- **Objaw:** na szybszym ekranie wszystko porusza się szybciej.
- **Przyczyna:** ruch liczony w klatkach, a nie w upływie czasu.
- **Rozwiązanie:** każdy ruch zależy od czasu, który upłynął.


## HAK-008 [zapis] Postęp ginie przy zamknięciu karty
- **Objaw:** po ponownym otwarciu gry brakuje ostatnich minut postępu.
- **Przyczyna:** zapis wywołany przy zamknięciu karty (`beforeunload`) potrafi nie zdążyć, zwłaszcza pod obciążeniem. W jednym z poprzednich projektów ginął przy około 2% zamknięć w Edge.
- **Rozwiązanie:** zapis w trakcie gry, po każdej istotnej zmianie i przy ukryciu karty (`visibilitychange`), a zapis przy zamknięciu tylko jako dodatek.


## HAK-009 [zapis] Dane gry zniknęły same
- **Objaw:** po dłuższej przerwie zapis zniknął.
- **Przyczyna:** przeglądarka może wyczyścić dane strony przy braku miejsca, jeśli strona nie ma trwałego przechowywania. Firefox pyta o nie użytkownika.
- **Rozwiązanie:** prośba o trwałe przechowywanie w sensownym momencie (po pierwszym zapisie, z jednym zdaniem wyjaśnienia) i eksport zapisu do pliku.


## HAK-010 [testy] Test przechodzi osobno, a pada w pełnym przebiegu
- **Objaw:** testy czasowe padają przy obciążonym komputerze albo w pełnej bramce kategorii.
- **Przyczyna:** test czeka stały czas, a komputer właściciela bywa zajęty.
- **Rozwiązanie:** test czeka na zdarzenie, a nie na zegar: fonty przez `FontFace.load`, zniknięcie elementu przez `MutationObserver`, koniec ruchu przez `finished` animacji.


## HAK-011 [testy] Dźwięk działa w testach, a u gracza milczy
- **Objaw:** w testach automatycznych dźwięk gra, w Firefoksie gracza nie.
- **Przyczyna:** przeglądarki blokują dźwięk do pierwszej interakcji, a testy mają tę blokadę wyłączoną.
- **Rozwiązanie:** kontekst dźwięku budzony pierwszym kliknięciem, sprawdzenie na prawdziwej ścieżce.


## HAK-012 [dźwięk] Klik na początku albo końcu dźwięku, dziura w pętli
- **Objaw:** trzask przy starcie i stopie dźwięku, przerwa na granicy zapętlonego tła.
- **Przyczyna:** fala ucięta poza przejściem przez zero; MP3 dodaje ciszę na początku i końcu pliku.
- **Rozwiązanie:** narastanie i wygaszanie każdego dźwięku, pętle w Opusie. (Opus nie dodaje ciszy na brzegach pliku).


## HAK-013 [pełny ekran] Esc wyłącza pełny ekran zamiast otworzyć menu
- **Objaw:** gra nie widzi naciśnięcia Esc w pełnym ekranie.
- **Przyczyna:** przeglądarka rezerwuje Esc dla wyjścia z pełnego ekranu; Firefox nie obsługuje blokady klawiatury.
- **Rozwiązanie:** wyjście z pełnego ekranu automatycznie pauzuje grę i otwiera menu.


## HAK-014 [przejścia] Kliknięcie w trakcie zmiany ekranu przepada
- **Objaw:** w Edge kliknięcie w ciągu kilkuset milisekund od zmiany ekranu nie działa.
- **Przyczyna:** w trakcie przejścia widoku (View Transitions) Chromium kieruje trafienia na element główny strony.
- **Rozwiązanie:** krótkie przejścia między ekranami i świadomość, że w Chromium w ich trakcie kliknięcia nie dochodzą.


## HAK-015 [przejścia] Pomiar elementu daje złe wymiary albo pozycję
- **Objaw:** element mierzony przy montowaniu ma przesunięte albo przeskalowane pudełko.
- **Przyczyna:** pomiar trafia w animację wejścia, a `getBoundingClientRect()` uwzględnia przekształcenie.
- **Rozwiązanie:** mierzysz po zakończeniu ruchu albo wymiar układu bez przekształceń.


## HAK-016 [przejścia] Pierwsza animacja w świeżej karcie stoi w miejscu
- **Objaw:** element w nowo otwartej karcie przez 100–150 ms pozostaje niewidoczny, a potem przeskakuje.
- **Przyczyna:** animacja startuje, zanim przeglądarka wyrenderowała pierwsze klatki.
- **Rozwiązanie:** start animacji po dwóch klatkach `requestAnimationFrame` (przez harmonogram klatek).


## HAK-017 [Svelte] Lista nie gra wejścia razem z rodzicem
- **Objaw:** elementy listy pojawiają się skokowo, gdy montuje się cały blok.
- **Przyczyna:** przejścia w Svelte są domyślnie lokalne: nie grają, gdy tworzony jest blok nadrzędny.
- **Rozwiązanie:** modyfikator `|global` tam, gdzie wejście ma zagrać razem z rodzicem.


## HAK-018 [Svelte] Animacja listy skaluje tekst albo nie działa
- **Objaw:** tekst rozciąga się w trakcie przestawiania elementów albo animacja nie rusza.
- **Przyczyna:** `flip` animuje także skalę; `animate:` działa tylko na jedynym dziecku bloku `{#each}`.
- **Rozwiązanie:** przesunięcie bez skalowania, `animate:` na jedynym dziecku bloku.


## HAK-019 [CSS] Zamknięty dymek albo okienko nagle widoczne
- **Objaw:** element, który powinien być ukryty, pojawia się po zmianie stylów rodzica.
- **Przyczyna:** reguła rodzica ustawiająca `display` dzieciom nadpisała ukrycie elementu.
- **Rozwiązanie:** ukrywanie przez atrybut `hidden` albo mechanizm popover, a nie przez `display` podatne na reguły rodzica.


## HAK-020 [CSS] Linia przez całą wysokość przewijanego panelu ucina się
- **Objaw:** pionowa linia kończy się na wysokości widocznej części, a reszta przewija się bez niej.
- **Przyczyna:** linia jest rysowana w pojemniku, który się przewija.
- **Rozwiązanie:** rysujesz ją na rodzicu, który się nie przewija.


## HAK-021 [CSS] Wiersz tabeli w siatce traci kolumny
- **Objaw:** wiersz ustawiony absolutnie (np. na czas animacji) rozjeżdża się względem kolumn.
- **Przyczyna:** element z `subgrid` ustawiony absolutnie wypada z siatki rodzica.
- **Rozwiązanie:** animacja wierszy bez wyjmowania ich z siatki.


## HAK-022 [ekran] Cienkie linie rozmyte albo niesymetryczne
- **Objaw:** przy skalowaniu Windows 125–200% linie włosowe i ukośne kreski wyglądają nierówno, zwłaszcza w Edge.
- **Przyczyna:** grubość w pikselach CSS nie trafia w piksele urządzenia.
- **Rozwiązanie:** rysunek wymagający ostrości liczony w pikselach urządzenia, grubości zaokrąglane do nich. Sprawdzenie przy skalowaniu 100%, 125% i 150%.


## HAK-023 [czcionki] Pojedyncze litery w innym kroju
- **Objaw:** „ł", „ą" albo „ś" wyglądają inaczej niż reszta tytułu.
- **Przyczyna:** font bez polskich znaków; przeglądarka podstawia brakujące litery z kroju systemowego.
- **Rozwiązanie:** fonty sprawdzone pod kątem zestawu latin-ext przed wyborem.


## HAK-024 [ikony] Flagi i symbole wyglądają różnie albo jak litery
- **Objaw:** emoji flagi wyświetla się jako dwie litery, symbole wyglądają inaczej na każdym systemie.
- **Przyczyna:** emoji to znaki fontu systemowego; Windows nie wyświetla emoji flag.
- **Rozwiązanie:** ikony z Lucide albo game-icons.net, nigdy emoji.
