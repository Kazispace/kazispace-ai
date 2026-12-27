# Design tokens (copy)

`tokens.resolved.json` is a copy of `tokens/build/tokens.resolved.json` from the
**kazispace-ui** repository, the design source of truth for every frontend.
`tailwind.config.ts` reads its colour values from this file instead of hard-coding hex.

- **Source:** kazispace-ui #270 (KAZI-1807, tokens 0.8: the five `color.updates.*` tokens for the homepage's 最新动态).
  SHA-256 of the file: `29c29198d6ca7c36ca342e40e2a45203a82568e28b250a0d8212d17b37a6a9a3`.
  ❌ Former: kazispace-ui `main` @ `2a0dc5c` (#197, tokens 0.7); before that `main` @ `b937a1b` (#143, tokens 0.6); before that `969c174` (#126, tokens 0.5).
- **To update:** copy the file again from kazispace-ui (never edit it by hand), update the
  source line and hash above and `SOURCE_SHA256` in `tokens.test.ts`, then run `npm test`. `tokens.test.ts` checks that every token the Tailwind config uses still
  exists and resolves to a hex colour.
