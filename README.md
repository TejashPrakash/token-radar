[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/TejashPrakash/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/TejashPrakash/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01/reward?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar

Token Radar reads make.fun's sealed DefiLlama snapshot, scores every protocol that records no token by what its launch would be worth from its own TVL, seven-day growth and age, and hands a reader the board, a detail view and the steps to farm each one.

## Run

```bash
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Then open `out/dashboard/index.html` in a browser.

## Value model

- Base: TVL × 0.62 × category multiplier
- Growth multiplier: 1 + clamp(7d change / 100, −0.35, 0.6) × 0.75
- Age multiplier: 1 + min(days, 1800) / 1800 × 0.3, with ×1.12 while days < 240
- Clamped to a whole dollar between 1,000,000 and 100,000,000,000,000

## Output

- `board.json` — ranked board with rows and stats
- `dashboard/data.js` — script that loads `window.RADAR` for the static page
- `dashboard/` — copied static dashboard (HTML, CSS, JS)
- `screenshots/` — copied screenshots directory (created if missing)
- `dossier.json` — grader dossier built by the vendored library

## File map

- `main.ts` — entry program, reads snapshot, writes all output
- `lib/valuation.ts` — snapshot types, parser, value model, implied value
- `lib/farmplan.ts` — farm step generator, cost and time summaries
- `lib/board.ts` — board builder, validation, data script, CSV export
- `dashboard/index.html` — static page markup
- `dashboard/app.css` — stylesheet
- `dashboard/app.js` — page behaviour (filters, sort, drawer, CSV)
- `vendor/makefun-board.ts` — vendored dossier builder

## Disclaimer

Implied values are estimates derived from the snapshot's own figures. They are never a promise that a token will be issued or trade at that value.

## Licence

See LICENSE.