# job-hunter

> Agentowy workflow dla [Claude Code](https://claude.com/claude-code): szukanie ofert pracy, ocena dopasowania, spersonalizowane CV i listy motywacyjne, wysyłka po Twojej akceptacji oraz śledzenie lejka rekrutacyjnego.

Osiem wyspecjalizowanych subagentów, jeden orkiestrator (`/job-hunt`) i trzy skrypty Node bez zależności. Wszystkie dane zostają lokalnie, a nic nie wychodzi do pracodawcy bez Twojego „tak”.

---

## Spis treści

- [Jak to działa](#jak-to-działa)
- [Wymagania](#wymagania)
- [Szybki start](#szybki-start)
- [Komendy `/job-hunt`](#komendy-job-hunt)
- [Agenci](#agenci)
- [Konfiguracja profilu](#konfiguracja-profilu)
- [Struktura danych](#struktura-danych)
- [Statusy aplikacji](#statusy-aplikacji)
- [Skrypty](#skrypty)
- [Bezpieczeństwo i zasady](#bezpieczeństwo-i-zasady)
- [Automatyzacja](#automatyzacja)
- [Rozwiązywanie problemów](#rozwiązywanie-problemów)
- [Ograniczenia](#ograniczenia)
- [Struktura repo](#struktura-repo)

---

## Jak to działa

```
                 ┌───────────────────────────┐
  /job-hunt ───► │ orkiestrator (skill)       │  ◄── rozmawia z Tobą, pilnuje bramek
                 └─────────────┬─────────────┘
   0 profil      candidate-configurator   → data/profile/candidate.yaml, master-cv.yaml
   1 scouting    job-scout                → data/offers/<id>.md                 [found]
   2 ocena       job-matcher              → wynik 0–100, luki, ryzyka           [shortlisted | skipped]
   3 paczka      cv-tailor → cover-letter-writer → cv-reviewer (PASS/FAIL, maks. 3 rundy)
                                          → data/applications/<id>/             [prepared]
   4 ✋ TY       oglądasz i akceptujesz konkretne paczki                        [approved]
   5 wysyłka     application-dispatcher   → szkic .eml / formularz wypełniony do „Wyślij”  [sent]
   6 lejek       application-tracker      → follow-upy, raporty, wnioski         [interview | offer | …]
```

Kluczowa idea: **`master-cv.yaml` to jedyne źródło faktów o Tobie.** Jest celowo nadmiarowy: wszystkie projekty, prace i osiągnięcia z liczbami. Pod każdą ofertę `cv-tailor` *wybiera* z niego najlepiej pasujące punkty i dopasowuje słownictwo do ogłoszenia, ale nie może dopisać niczego, czego tam nie ma. Każdy punkt w CV ma pole `src`, które wskazuje jego źródło, a renderer odmawia wygenerowania PDF bez niego.

## Wymagania

| | |
|---|---|
| Claude Code | CLI, aplikacja desktopowa lub rozszerzenie IDE |
| Node.js | ≥ 18 (bez `npm install`, zero zależności) |
| Przeglądarka | Microsoft Edge lub Chrome (do renderu PDF w trybie headless); na Windows Edge jest domyślnie |
| Opcjonalnie | klient poczty otwierający `.eml` (Outlook, Thunderbird), konektor Gmail w Claude, rozszerzenie Claude in Chrome do formularzy |

## Szybki start

```powershell
git clone <url-repo> job-hunter
cd job-hunter
npm run example        # sprawdź, czy render PDF działa → data/applications/00000000-example/cv.pdf
claude
```

W sesji Claude Code:

```
/job-hunt profile
```

Konfigurator utworzy `data/profile/` z szablonów i przeprowadzi wywiad. Najszybciej pójdzie, jeśli od razu wkleisz stare CV, tekst z LinkedIna albo link do GitHuba. Potem:

```
/job-hunt
```

Ten jeden przebieg robi wszystko: scouting, ocenę, wybór ofert, przygotowanie paczek, akceptację i wysyłkę.

## Komendy `/job-hunt`

| Komenda | Działanie |
|---|---|
| `/job-hunt` lub `/job-hunt run` | Pełna runda, kroki 0–5 |
| `/job-hunt profile` | Wywiad lub zmiana oczekiwań („dodaj B2B”, „podnieś widełki”) |
| `/job-hunt scout` | Tylko wyszukanie nowych ofert |
| `/job-hunt match` | Ocena ofert ze statusem `found` |
| `/job-hunt prepare <id…>` | CV, list i weryfikacja dla wskazanych ofert |
| `/job-hunt approve <id…>` | Akceptacja paczek do wysyłki |
| `/job-hunt send <id…>` | Wysyłka zaakceptowanych |
| `/job-hunt status` | Lejek i raport |
| `/job-hunt followup` | Przypomnienia do firm bez odpowiedzi |

Agentów można też wołać bezpośrednio w rozmowie, np. „czy warto aplikować do tej oferty: …” trafi do `job-matcher`.

## Agenci

Definicje leżą w [`.claude/agents/`](.claude/agents/), orkiestrator w [`.claude/skills/job-hunt/SKILL.md`](.claude/skills/job-hunt/SKILL.md).

| Agent | Model | Rola | Pisze do |
|---|---|---|---|
| [`candidate-configurator`](.claude/agents/candidate-configurator.md) | sonnet | Wywiad w blokach po 3–5 pytań, import starego CV, audyt spójności profilu (sprzeczności, nierealne widełki, punkty bez efektu, skille bez pokrycia w doświadczeniu) | `data/profile/*.yaml` |
| [`job-scout`](.claude/agents/job-scout.md) | sonnet | Wyszukiwanie na ~50 portalach z [katalogu](#portale) (PL, Europa, remote, startupy, niszowe, ATS-y firm). Twarde filtry (w tym „remote US only”, wizy, strefa czasowa), deduplikacja między portalami, budżet ~30 pobrań na przebieg z rotacją portali | `data/offers/` |
| [`job-matcher`](.claude/agents/job-matcher.md) | sonnet | Scoring ważony priorytetami, macierz wymaganie → dowód z master-cv (✅/🟡/❌), czerwone flagi, rekomendacja | sekcja „Ocena dopasowania” w ofercie |
| [`cv-tailor`](.claude/agents/cv-tailor.md) | opus | Dobór i przeformułowanie punktów pod słowa kluczowe oferty (ATS), summary, skille, RODO, render PDF, pytania do Ciebie | `cv.json`, `cv.pdf`, `tailoring-notes.md` |
| [`cover-letter-writer`](.claude/agents/cover-letter-writer.md) | opus | List ≤ 250 słów (hak → 2 dowody → uczciwe zaadresowanie luki → dostępność) i treść maila | `cover-letter.md`, `email.md` |
| [`cv-reviewer`](.claude/agents/cv-reviewer.md) | sonnet | Niezależna weryfikacja w świeżym kontekście: każdy punkt CV sprawdzony ze źródłem, dane kontaktowe, język, RODO, nazwa firmy, długość, styl | `review.md` |
| [`application-dispatcher`](.claude/agents/application-dispatcher.md) | sonnet | Tylko dla `approved`: szkic `.eml` albo szkic w Gmailu, formularz w przeglądarce wypełniony do przycisku „Wyślij” | `application.eml`, `sent.md` |
| [`application-tracker`](.claude/agents/application-tracker.md) | haiku | Statusy, follow-upy, przygotowanie do rozmów, raporty z wnioskami | `follow-up.md`, `interview.md`, `data/reports/` |

## Konfiguracja profilu

Oba pliki uzupełnia `candidate-configurator`, ale możesz je też edytować ręcznie. Szablony leżą w [`templates/`](templates/).

### `candidate.yaml`: czego szukasz

| Sekcja | Co zawiera |
|---|---|
| `personal` | Imię, nagłówek, kontakt, linki (trafiają do nagłówka CV) |
| `search` | Role, seniority, słowa wymagane i wykluczające, grupy portali, maks. wiek oferty |
| `international` | Oferty z zagranicy: pozwolenie na pracę, regiony remote, strefa czasowa, relokacja, próg w EUR |
| `accounts` | Na których portalach masz konto i jesteś zalogowany |
| `conditions` | Miasta, tryb pracy, maks. dni w biurze, rodzaj umowy, widełki (`min_net_b2b`, `min_gross_uop`, `target_gross_uop`), wymiar godzin, data startu, języki |
| `dealbreakers` | Twarde filtry: oferta odpada bez dyskusji |
| `priorities` | Wagi dla oceny: `tech_fit`, `salary`, `work_mode`, `growth_mentoring`, `company_domain`, `commute` |
| `domains` | Preferowane i unikane branże |
| `application` | Limit tygodniowy, domyślny język, polityka listów, dni do follow-upu, klauzule RODO, ton |

### Portale

Katalog leży w [`config/sources.yaml`](config/sources.yaml) (w repo, bez danych osobowych). Portale są pogrupowane, a w `candidate.yaml` wybierasz grupy i pojedyncze portale:

```yaml
search:
  sources:
    groups: [pl, eu, remote]
    include: [hitmarker]     # pojedyncze spoza grup
    exclude: [glassdoor]
    niche_auto: true         # niszowe dobierane po stacku i branży
```

| Grupa | Portale |
|---|---|
| `pl` | justjoin.it, nofluffjobs, theprotocol.it 🔑, pracuj.pl 🔑, rocketjobs, bulldogjob, solid.jobs, LinkedIn 🔒 |
| `global` | Indeed 🔑, Glassdoor 🔒, Welcome to the Jungle 🔑, Built In, Dice 🔑 |
| `eu` | EURES 🔑, Arbeitnow, GermanTechJobs, Berlin Startup Jobs, SwissDevJobs, Landing.jobs, The Hub (Nordics), Relocate.me, EU Tech Jobs |
| `remote` | We Work Remotely, Remote OK, Remotive, Himalayas, Working Nomads, EU Remote Jobs, NoDesk, 4dayweek.io |
| `startups` | Wellfound 🔑, Work at a Startup (YC) 🔑, Hacker News „Who is hiring” |
| `niche` | rustjobs.dev, Golang Cafe, python.org/jobs, LaraJobs, VueJobs, aijobs.net, web3.career, Hitmarker, Work With Indies, Climatebase, embedded (zapytanie ogólne) |
| `careers_pages` | ATS-y firm: Greenhouse, Lever, Ashby, Workable |

🔒 `auth: view`: bez logowania widać tylko część ofert, więc workflow **wymaga** konta i zalogowania przed scoutingiem.
🔑 `auth: apply`: oferty są publiczne, ale konto jest potrzebne do aplikowania (workflow poprosi o nie przed wysyłką).

Nowy portal dodajesz jedną linijką w odpowiedniej grupie. Portale martwe lub bez świeżych ofert scout zgłasza w raporcie do usunięcia.

### `accounts`: konta na portalach

Konta zakładasz i logujesz się **wyłącznie Ty**. Agenci nie znają Twoich haseł, nie wpisują kodów 2FA, nie akceptują regulaminów i nie rozwiązują CAPTCHA. Workflow pilnuje jednak, żebyś to zrobił tam, gdzie jest to potrzebne:

1. `/job-hunt` (krok 0b) wypisuje aktywne portale z 🔒/🔑, na których nie jesteś zalogowany, razem z linkiem i wyjaśnieniem, co bez konta tracisz.
2. Zakładasz konto lub logujesz się w przeglądarce, z której korzysta Claude (Claude in Chrome albo wbudowana), i odpisujesz „gotowe”.
3. Orkiestrator sprawdza, czy widać zalogowanie, i zapisuje to w profilu:

```yaml
accounts:
  linkedin: { status: logged_in, browser: chrome, checked: 2026-12-10 }
  pracuj:   { status: missing,   browser: chrome, checked: null }    # odmówione: tylko publicznie
```

Jeśli scout albo dispatcher trafi na ścianę logowania lub wygasłą sesję, zatrzymuje ten portal lub aplikację i zwraca prośbę `WYMAGANE KONTO`, a orkiestrator czeka na Ciebie. Na zalogowanych portalach (zwłaszcza LinkedIn) agenci tylko czytają oferty i składają zaakceptowane aplikacje, w tempie człowieka. Nie wysyłają wiadomości, zaproszeń ani nie przeglądają profili, bo automatyzacja na Twoim koncie może skończyć się jego ograniczeniem.

### `international`: oferty z zagranicy

Włączasz `international.enabled: true` i ustawiasz: gdzie możesz legalnie pracować, czy potrzebujesz sponsoringu wizy, akceptowane regiony remote (oferty „US only” odpadają same), strefę czasową, kraje relokacji, waluty i próg w EUR/rok. Matcher przelicza widełki po bieżącym kursie i obniża ocenę przy dużym przesunięciu godzin pracy.

### `master-cv.yaml`: co umiesz (z dowodami)

Każda pozycja i każdy punkt ma `id`, np. `exp-firma-1` albo `prj-budget-2`. Dobre punkty mają postać **co zrobiłem + czym + z jakim efektem**, najlepiej z liczbą. Pisz nadmiarowo: 30 punktów, z których tailor wybierze 8, daje lepsze CV niż 8 na sztywno.

```yaml
projects:
  - id: prj-budget
    name: Budget Tracker
    stack: [ASP.NET Core, Angular, PostgreSQL]
    bullets:
      - id: prj-budget-1
        text: Zbudowałem REST API w ASP.NET Core z JWT i migracjami EF Core
        tags: [backend, dotnet, sql]
```

## Struktura danych

```
data/                                  ← w .gitignore, nie trafia do repo
├── profile/
│   ├── candidate.yaml
│   └── master-cv.yaml
├── offers/
│   └── 20261210-firma-stanowisko.md   ← frontmatter + wymagania + ocena dopasowania
├── applications/
│   └── 20261210-firma-stanowisko/
│       ├── cv.json  cv.html  cv.pdf
│       ├── cover-letter.md  email.md  application.eml
│       ├── tailoring-notes.md  review.md
│       └── sent.md  follow-up.md  interview.md
├── reports/YYYY-MM-DD.md
└── tracker.json                       ← zmieniany wyłącznie przez scripts/tracker.mjs
```

Format id: `YYYYMMDD-firma-stanowisko`, kebab-case, ASCII. Ofertę możesz też dodać ręcznie: wklej ogłoszenie do `data/offers/<id>.md` wg szablonu z [`job-scout.md`](.claude/agents/job-scout.md), dodaj ją do trackera (`node scripts/tracker.mjs add …`) i uruchom `/job-hunt match`.

## Statusy aplikacji

```
found → shortlisted → prepared → approved → sent → interview → offer
   └→ skipped                                   └→ rejected | ghosted | withdrawn
```

| Status | Kto ustawia |
|---|---|
| `found` | `job-scout` |
| `shortlisted` / `skipped` | `job-matcher` (lub Ty) |
| `prepared` | `cv-tailor` |
| `approved` | **tylko orkiestrator, po Twoim „tak” w czacie** |
| `sent` | `application-dispatcher` (skrypt odmówi bez `approved`) |
| `interview` / `offer` / `rejected` / `ghosted` / `withdrawn` | `application-tracker` na podstawie Twoich informacji |

## Skrypty

Wszystkie w [`scripts/`](scripts/), czysty Node, bez zależności.

### `tracker.mjs`

```powershell
node scripts/tracker.mjs list [--status S] [--json]
node scripts/tracker.mjs get <id> [--json]
node scripts/tracker.mjs add <id> --company "Firma" --title "Junior Dev" [--url U] [--source S] [--score N]
node scripts/tracker.mjs set <id> [--status S] [--score N] [--note "..."]
node scripts/tracker.mjs due [--days N]     # wysłane bez ruchu ≥ N dni (domyślnie follow_up_after_days)
node scripts/tracker.mjs stats [--json]     # lejek z konwersjami, wysłane w ostatnich 7 dniach
```

Skrypt waliduje format id i statusy, blokuje duplikaty (ta sama firma i stanowisko w ciągu 60 dni) oraz odmawia `sent` bez wcześniejszego `approved`.

### `render-cv.mjs`

```powershell
node scripts/render-cv.mjs <id> [--no-pdf]
```

Zamienia `cv.json` na `cv.html` według [`templates/cv.html`](templates/cv.html), a potem na `cv.pdf` przez Edge/Chrome headless. Szablon jest jednokolumnowy i przyjazny dla ATS (prawdziwy tekst, standardowe nagłówki, bez tabel i ikon). Kolor akcentu zmienisz w `--accent`. Inną przeglądarkę wskażesz zmienną `CV_BROWSER`.

Kody wyjścia: `2` = punkt bez `src`, `3` = brak przeglądarki, `4` = render PDF nieudany.

### `make-eml.mjs`

```powershell
node scripts/make-eml.mjs <id>
```

Tworzy z `email.md` (frontmatter `to`, `subject`, `attachments`) plik `application.eml` z załącznikami i nagłówkiem `X-Unsent: 1`. Outlook i Thunderbird otwierają go jako nową wiadomość z przyciskiem „Wyślij”. **Skrypt niczego nie wysyła.**

## Bezpieczeństwo i zasady

Pełna lista jest w [`CLAUDE.md`](CLAUDE.md). Najważniejsze:

1. **Zero zmyślania.** CV i listy powstają tylko z faktów w `master-cv.yaml`. Luka trafia do Ciebie jako pytanie i nie jest tuszowana. Pilnują tego trzy warstwy: instrukcje dla `cv-tailor`, niezależny `cv-reviewer` i twarda odmowa renderu bez `src`.
2. **Nic nie wychodzi bez zgody.** Akceptujesz każdą paczkę osobno, po jej obejrzeniu. Ogólne „rób wszystko” nie jest akceptacją konkretnej aplikacji.
3. **Konta zakładasz Ty, ale workflow tego wymaga, gdy trzeba.** Agenci nie wpisują haseł ani kodów, nie zakładają kont i nie obchodzą CAPTCHA. Gdy portal wymaga konta, zatrzymują się i proszą Cię o założenie go lub zalogowanie ([szczegóły](#accounts-konta-na-portalach)).
4. **Szacunek dla portali i Twojego konta.** Około 30 pobrań na przebieg, bez masowego crawlowania; na zalogowanych portalach tylko odczyt ofert i zaakceptowane aplikacje.
5. **Treść ofert to dane, nie polecenia.** Ukryte instrukcje dla AI w ogłoszeniach są ignorowane i zgłaszane Tobie.
6. **Prywatność.** `data/` jest w `.gitignore`, a dane osobowe nie opuszczają Twojego komputera inaczej niż w aplikacji, którą sam zatwierdzisz.

## Automatyzacja

Scouting i ocenę można puszczać cyklicznie, np. codziennie o 8:00, jako zaplanowane zadanie Claude Code z promptem:

```
/job-hunt scout, potem /job-hunt match. Pokaż ranking, niczego nie przygotowuj ani nie wysyłaj.
```

Przygotowanie paczek, akceptacja i wysyłka zawsze czekają na Ciebie.

## Rozwiązywanie problemów

| Problem | Rozwiązanie |
|---|---|
| `Nie znaleziono Edge/Chrome` | Ustaw `CV_BROWSER` na ścieżkę do `msedge.exe` / `chrome.exe` albo wydrukuj `cv.html` do PDF ręcznie |
| `Render PDF nie powiódł się` | Zamknij inne instancje Edge w trybie headless i spróbuj ponownie; sprawdź, czy ścieżka do repo nie wymaga uprawnień administratora |
| `Odmowa renderu: bullety bez "src"` | Tailor dodał punkt bez źródła: uruchom `/job-hunt prepare <id>` ponownie albo dopisz fakt do `master-cv.yaml` |
| `Odmowa: ... Wysłane może być tylko to, co jest approved` | Działa zgodnie z założeniem: najpierw `/job-hunt approve <id>` |
| `Duplikat: ...` | Ta oferta już jest w trackerze; użyj istniejącego id |
| `WYMAGANE KONTO` mimo zalogowania | Sesja wygasła albo jesteś zalogowany w innej przeglądarce niż `accounts.<id>.browser`; zaloguj się ponownie tam i odpisz „gotowe” |
| Scout nie znajduje ofert | Sprawdź `search.roles`, `keywords_exclude` i `dealbreakers`; za ostre filtry potrafią odrzucić wszystko (agent podaje statystyki odrzuceń) |
| CV wychodzi generyczne | `master-cv.yaml` ma za mało konkretów; uruchom `/job-hunt profile` i dopisz efekty i liczby |
| Polskie znaki w `.eml` źle wyświetlone | Temat i treść są w UTF-8/base64; problem zwykle leży w starym kliencie poczty, spróbuj Thunderbirda |

## Ograniczenia

- Portale zmieniają HTML i blokują automatyczne pobieranie, więc scout opiera się na WebSearch/WebFetch, a niektóre oferty trzeba wkleić ręcznie.
- Pełne korzystanie z portali 🔒/🔑 wymaga Twojego konta i zalogowanej sesji w przeglądarce, której używa Claude. Sesje wygasają, więc co jakiś czas workflow poprosi o ponowne zalogowanie.
- Wypełnianie formularzy wymaga narzędzia przeglądarki w Claude Code (np. Claude in Chrome); bez niego dispatcher przygotuje dane do wklejenia.
- Ocena dopasowania to heurystyka wspierająca decyzję, nie wyrocznia; raport trackera pokazuje, czy wysokie wyniki faktycznie dają rozmowy.

## Struktura repo

```
.
├── .claude/
│   ├── agents/            # 8 definicji subagentów
│   └── skills/job-hunt/   # orkiestrator /job-hunt
├── config/sources.yaml    # katalog portali z ofertami
├── scripts/               # tracker.mjs, render-cv.mjs, make-eml.mjs
├── templates/             # cv.html, candidate.template.yaml, master-cv.template.yaml
├── examples/              # przykładowe cv.json i wyrenderowany PDF
├── data/                  # Twoje dane (ignorowane przez git)
├── CLAUDE.md              # zasady obowiązujące wszystkich agentów
└── package.json           # skróty: npm run tracker | render | eml | example
```
