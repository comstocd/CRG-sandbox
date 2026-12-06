# Admit Builder (test)

A test build of the combination-morbidity admission checklist for the Clinical Reference Suite. Pick one or more admission diagnoses, tick modifiers (HFrEF, CKD and so on), and get one merged checklist: a level-of-care summary, resolved conflicts, the interaction rules that fired with their sources, one combined workup, and each card in full.

**Test build: for evaluation only, not for clinical use.**

## What is in it

- 59 cards: the five Admission Checklists tabs (CAP, COPD exacerbation, heart failure, AF with RVR, sepsis), the 42 time-critical checklists, an Influenza card written from IDSA Influenza 2019, and 11 floor-admission cards (`data/source/floor/`): nonvariceal upper GI bleed, C. difficile, complicated UTI, cellulitis, hyponatremia, AKI, syncope, chest pain without established ACS, delirium and falls, hip fracture (medical co-management), and anemia and iron deficiency. The hip fracture card uses two web sources not filed in D:\Guidelines: AAOS Hip Fractures 2021 and ASH 2019 surgical VTE prevention. The anemia card's GI evaluation comes from AGA 2020, which is filed (155).
- 10 modifiers. HFrEF, CKD, MDR organism, cirrhosis, diabetes and anticoagulation have rules; immunosuppression, frailty, pregnancy and long QT have none yet. When a selected modifier has no rule for the selected cards, the app says so.
- 43 interaction rules (`data/rules.json`), each with its trigger, sources (guideline, D:\Guidelines file number, locator) and the date it was checked.

## How it works

- `index.html` is the whole app: one file, with the card data, rules and code embedded. It runs offline once loaded (service worker in `sw.js`).
- Updates: a new build downloads in the background and waits. An "Update available" button appears in the header; tapping it switches to the new build and reloads. The selected cards stay (they live in the address); Yes/No ticks clear, so the first tap warns if any are set. The app checks for a new build when it comes back to the foreground and once an hour.
- Nothing about a patient is stored. Selections live only in the page address (for example `#c=copd-exacerbation,influenza&m=hfref`), so a link reproduces a checklist.
- Rule types: `conflict` (cards disagree and a source settles it), `info` (an interaction with a source), `review` (an overlap with no rule written yet; the clinician decides).

## Editing

Do not edit `index.html`, `sw.js` or `manifest.webmanifest` by hand; the build writes them.

| To change | Edit |
| --- | --- |
| Card text | `data/source/*.md` (same format as the checklist files) |
| Modifiers | `data/modifiers.json` |
| Interaction rules | `data/rules.json` |
| Layout and styles | `src/template.html` |
| Merge logic | `src/engine.js` |
| Screen behavior | `src/app.js` |

Card directives go on the line under a card's `##` title: `<!-- id: cap; common; short: CAP -->`.

## Build and test

Needs Python 3 and Node 18 or later.

```
python3 tools/build.py          # validate, then write index.html, sw.js, manifest.webmanifest
node tests/run_tests.js         # run the case vignettes against the engine
python3 tools/build.py --check  # validate only
```

The build stops on: duplicate ids, a table row whose cell count differs from its header, a card with no Source line, a rule trigger that names an unknown card or modifier, a rule without sources or a verified date, a rule highlight whose text is not on the card, any em dash, and any script block that fails `node --check`. The service-worker cache name changes on every build, so an installed iPad picks up the new version the next time it is online.

GitHub Actions (`.github/workflows/test.yml`) runs both on every push.

## Deploy to GitHub Pages

1. Create the repository and push this folder.
2. Settings, Pages: deploy from branch `main`, folder `/ (root)`.
3. Open the Pages URL on the iPad in Safari, then Share, Add to Home Screen.

## Known limits of this test

- Most modifiers have no rules yet.
- The Influenza card is new content, not from the Admission Checklists doc.
- Yes/No answers are not saved and reset on reload, by design.
