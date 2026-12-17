# Design tokens (copy)

`tokens.resolved.json` is a copy of `tokens/build/tokens.resolved.json` from the
**kazispace-ui** repository, the design source of truth for every frontend.
`tailwind.config.ts` reads its colour values from this file instead of hard-coding hex.

- **Source:** kazispace-ui `main` @ `2a0dc5c` (#197 merged, KAZI-1695: the four `color.exam.*` tokens for Exam's Past sets).
  SHA-256 of the file: `ef74e62e16777cce5186d49d070e2ab865f86508c7927178ab2fd745d1847e27`.
  ❌ Former: kazispace-ui `main` @ `b937a1b` (#143, tokens 0.6); before that `969c174` (#126, tokens 0.5).
- **To update:** copy the file again from kazispace-ui (never edit it by hand), update the
  source line and hash above and `SOURCE_SHA256` in `tokens.test.ts`, then run `npm test`. `tokens.test.ts` checks that every token the Tailwind config uses still
  exists and resolves to a hex colour.
