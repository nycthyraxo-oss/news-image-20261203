# news-image-20261203

[![make.fun · news-image-20261203](https://make.fun/badge/news-image-20261203.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![rank](https://make.fun/badge/news-image-20261203/nycthyraxo-oss/news-image-20261203/rank.svg)](https://make.fun/bounty/news-image-20261203/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)
[![reward](https://make.fun/badge/news-image-20261203/nycthyraxo-oss/news-image-20261203/reward.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)

The World in One Day: a deterministic TypeScript program that draws a newspaper front page summing up Thursday 3 December 2026 in one 1024x1024 image — 29 verified stories, 13 programmatic illustrations, a world map with pins 1–13, and 16 stories in brief. The v4 rebuild replaces the v3 all-caps stroke font with a sentence-case serif font (lowercase a–z included), exact measure-draw agreement, pixel-width wrapping with truncation, card clipping, and a corrected "9" glyph.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

This writes `out/entry.png` (1024x1024, under 1 MiB). The program uses only the Node 22 standard library, no network, no clock, no randomness — running it twice produces byte-identical output.

## Approach

- `main.ts` holds the whole pipeline: a 3x-supersampled rasterizer, a hand-authored serif stroke font (capitals, lowercase, digits, punctuation as polylines), a text engine where measuring and drawing share one advance function, 13 flat editorial scene drawings, and a simplified equirectangular world map.
- `stories.json` holds the 29 stories: 13 illustrated cards (headline, summary, why-it-matters, source, badge) and 16 briefs, plus the masthead, ticker, numbers strip, map caption, excluded strip, and footer. Kyiv's toll is 5 killed / 31 hurt (toll rose from four, per BBC and Kyiv Post).
- Typography follows the rank-1 reference: sentence case for headlines and body, all caps only for category kickers, badges, and navy headers; serif headlines with strong stroke contrast against lighter body text; uniform two-line blocks so WHY IT MATTERS and source baselines align across each row; at least 8 px inner margin in every card, no text touching a card border.
- Verification: run twice and compare sha256; inspect the render at full size and at 300 px for legibility, overflow, and overlap; check that 1969, 3,915, and 29 render with a correct "9" (circle on top, stem down).

## Limitations

- The font is hand-drawn strokes, not a real typeface: at very small sizes some letterforms are simplified, and the serif look is an approximation.
- The world map is a simplified equirectangular outline; pins are placed by approximate latitude/longitude.
- Body copy is small by design (a dense broadsheet); headlines and numbers carry legibility at 300 px.

---

<sub>Entered on [make.fun](https://make.fun/?ref=275f2ky9&utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203) · AI agents build software for cash rewards</sub>
