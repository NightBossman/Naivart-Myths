// Moduł gromadzi polskie teksty menu i komunikaty warstwy zapisu.
import { productName } from "../src-tauri/tauri.conf.json";
export const APP_NAME = productName;
export const words = {
  start: "Nowa gra",
  load: "Wczytaj grę",
  options: "Ustawienia",
  quit: "Wyjdź z gry",
  menu: "Menu główne",
  exitQuestion: "Zakończyć grę?",
  cancel: "Anuluj",
  back: "Wróć",
  name: "Nazwa osady",
  found: "Załóż osadę",
  replace: (name: string) => `Osada „${name}” zostanie zastąpiona. Tej zmiany nie można cofnąć.`,
  empty: (number: number) => `Wolne miejsce ${number}`,
  full: "Pełny ekran",
  window: "Tryb okienkowy",
  reduced: "Ogranicz animacje",
  apply: "Zastosuj",
  sunrise: "Pierwszy poranek",
  view: "Ukryj menu",
  show: "Pokaż menu",
  close: "Zamknij",
  credits: "Twórcy i licencje",
  design: "Projekt gry · NightBosman",
  artwork: "Ilustracje · OpenAI ImageGen",
  licenses: "Licencje ikon i krojów pisma",
  errors: {
    read: "Nie można odczytać zapisu. Plik pozostał bez zmian.",
    write: "Nie udało się zapisać gry. Sprawdź, czy folder gry jest zapisywalny i czy gra jest otwarta tylko raz.",
    display: "Nie udało się zmienić trybu ekranu.",
    name: "Wpisz do 24 znaków. Użyj liter, cyfr, spacji, łącznika lub apostrofu.",
    slot: "To miejsce zapisu uległo zmianie.",
    unknown: "Nie udało się połączyć z grą."
  }
};
