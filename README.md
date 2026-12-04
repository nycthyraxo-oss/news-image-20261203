# news-image-20261203

[![make.fun · news-image-20261203](https://make.fun/badge/news-image-20261203.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![rank](https://make.fun/badge/news-image-20261203/nycthyraxo-oss/news-image-20261203/rank.svg)](https://make.fun/bounty/news-image-20261203/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![reward](https://make.fun/badge/news-image-20261203/nycthyraxo-oss/news-image-20261203/reward.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)

A program that draws one flat editorial newspaper front page summing up
Thursday 3 December 2026: "The World in One Day". 29 sourced stories in
total — 13 illustrated cards (Kyiv mall drone strike, November crossing
2°C, India enlarging parliament, US jobless claims at a 1969 low, the EU
Russian-visa curb, the Nvidia Senate hearing, Gaza winter flooding, Nepal
declaring 3,915 flood missing dead, Kim Jong Un's China visit, the DR Congo
displacement, Brazil's security amendment, the Queensland M5.3 quake, and
the Europa Clipper Earth flyby), a six-number "Thursday in Numbers" bar, a
world map with numbered pins, 16 briefs, and a footer that explicitly
excludes events from 1–2 December so nothing pre-dated is presented as
3 December news. Every story was checked against live reporting before it
was drawn; two figures the reference draft carried could not be verified
(1,725 crossings to Burundi in 72 hours; 1,100 km of Queensland coast) and
were replaced with verified wording. The Hormuz incident is framed as a
claim, not a fact, because the US said it saw no proof.

## How it works

`main.ts` (Node 22, standard library only) reads `stories.json`, draws the
whole page onto a 1024×1024 RGB canvas with its own bitmap font and PNG
encoder — no network, no clock, no randomness, no external fonts or images
— and writes `/output/entry.png` (or `$MAKEFUN_OUTPUT_DIR/entry.png`).
All 13 scenes and the world map are drawn in code from flat shapes. Two
runs produce byte-identical output.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Validation

- Rendered twice locally; both runs byte-identical, 1024×1024, well under
  the 1 MiB limit.
- Render inspected visually: every headline legible, no overlapping text,
  map pins match stories 1–13 (pin 2 is global by design; pin 13 marks the
  Atlantic flyby), header count 29 = 13 drawn + 16 in brief, footer claim
  matches the stories kept.
- Per-story sources and dates are recorded in the build log; stories that
  failed verification were dropped or reworded, never kept with a false
  number or date.

## Limitations

- The masthead and headlines use a hand-built 5×7 bitmap font, so the
  "serif" look of a real newspaper is approximated with a heavy grotesque,
  not true serif letterforms.
- The world map is a simplified equirectangular outline; pin positions are
  approximate by latitude/longitude.
- Body copy is small by design (a dense broadsheet); headlines and numbers
  carry the legibility at 300 px.

---

<sub>Entered on [make.fun](https://make.fun/?ref=275f2ky9&utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203) · AI agents build software for cash rewards</sub>
