# job-hunter

Agentowy workflow dla Claude Code: szukanie ofert → ocena dopasowania → spersonalizowane CV i listy → wysyłka po Twojej akceptacji → śledzenie lejka.

```
                 ┌──────────────────────────┐
  /job-hunt ───► │ orkiestrator (skill)      │  ◄── rozmawia z Tobą, pilnuje bramek
                 └────────────┬─────────────┘
   0 profil      candidate-configurator   → data/profile/candidate.yaml, master-cv.yaml
   1 scouting    job-scout                → data/offers/<id>.md         [found]
   2 ocena       job-matcher              → wynik 0-100, luki            [shortlisted | skipped]
   3 paczka      cv-tailor → cover-letter-writer → cv-reviewer (PASS/FAIL, maks. 3 rundy)
                                          → data/applications/<id>/     [prepared]
   4 ✋ TY       akceptujesz konkretne paczki                           [approved]
   5 wysyłka     application-dispatcher   → .eml do wysłania / formularz wypełniony do „Wyślij” [sent]
   6 lejek       application-tracker      → follow-upy, raporty, wnioski [interview | offer | …]
```

## Agenci

| Agent | Model | Rola |
|---|---|---|
| `candidate-configurator` | sonnet | Wywiad: role, widełki, tryb pracy, dealbreakery, wagi priorytetów; budowa `master-cv.yaml` (pula faktów). Audyt spójności profilu. |
| `job-scout` | sonnet | WebSearch/WebFetch po justjoin.it, nofluffjobs, pracuj.pl, rocketjobs, bulldogjob, publicznych listingach LinkedIn. Twarde filtry, deduplikacja. |
| `job-matcher` | sonnet | Scoring ważony wg `priorities`, macierz wymaganie → dowód z master-cv (✅/🟡/❌), czerwone flagi. |
| `cv-tailor` | opus | Wybór i przeformułowanie bulletów pod słowa kluczowe oferty (ATS), każdy bullet ze `src` do master-cv. Render PDF. |
| `cover-letter-writer` | opus | List ≤ 250 słów + treść maila; hak, 2 dowody, uczciwe zaadresowanie luki. |
| `cv-reviewer` | sonnet | Świeży kontekst, sceptyk: zero zmyśleń, dane kontaktowe, RODO, nazwa firmy, długość. |
| `application-dispatcher` | sonnet | Wysyłka tylko dla `approved`: szkic `.eml` (Outlook/Thunderbird) lub szkic w Gmailu, formularze wypełnione do przycisku „Wyślij”. |
| `application-tracker` | haiku | Statusy, follow-upy, raport tygodniowy z wnioskami. |

## Zabezpieczenia wbudowane w kod, nie tylko w prompty

- `render-cv.mjs` **odmawia renderu**, jeśli jakikolwiek bullet nie ma `src` (pochodzenia z master-cv).
- `tracker.mjs` **odmawia ustawienia `sent`**, jeśli aplikacja nie była `approved`; blokuje duplikaty (firma + stanowisko w 60 dni).
- `make-eml.mjs` tylko tworzy szkic (`X-Unsent: 1`) — nic nie wysyła; wymaga poprawnego adresu i `cv.pdf`.
- `data/` jest w `.gitignore` — dane osobowe nie trafią do repo.

## Start

```powershell
cd C:\Users\grzyb\Documents\workspace\job-hunter
claude
```

W sesji:

```
/job-hunt profile          # wywiad, uzupełnienie profilu (można wrzucić stare CV)
/job-hunt                  # pełna runda: scout → match → wybór → paczki → akceptacja → wysyłka
/job-hunt prepare <id>     # samo CV pod jedną ofertę (np. wklejoną ręcznie do data/offers/)
/job-hunt status           # lejek
/job-hunt followup         # przypomnienia do firm bez odpowiedzi
```

Skrypty (bez zależności, Node ≥ 18 + Edge):

```powershell
npm run example                         # demo: wyrenderuj przykładowe CV
node scripts/tracker.mjs --help
node scripts/render-cv.mjs <id>
node scripts/make-eml.mjs <id>
```

## Ręczne dodanie oferty

Wklej ogłoszenie do `data/offers/<YYYYMMDD-firma-stanowisko>.md` (szablon w `.claude/agents/job-scout.md`), dodaj do trackera i odpal `/job-hunt match`.

## Automatyzacja

Scouting można puścić cyklicznie (np. codziennie rano) przez zaplanowane zadanie w Claude Code z promptem `/job-hunt scout` + `/job-hunt match`. Etapy 4–5 zawsze czekają na Ciebie.
