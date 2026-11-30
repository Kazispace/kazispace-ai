# Design tokens (copy)

`tokens.resolved.json` is a copy of `tokens/build/tokens.resolved.json` from the
**kazispace-ui** repository, the design source of truth for every frontend.
`tailwind.config.ts` reads its colour values from this file instead of hard-coding hex.

- **Source:** kazispace-ui `main` @ `969c174` (Kazispace/kazispace-ui#126 merged; tokens 0.5: the mobile tab bar in
  Radio's dark bar colour, D54). SHA-256 of the file:
  `328324877250f3cca50285160309809d92753e93ef8a1e249d22ae5f1d58b742`.
- **To update:** copy the file again from kazispace-ui (never edit it by hand), update the
  source line and hash above and `SOURCE_SHA256` in `tokens.test.ts`, then run `npm test`. `tokens.test.ts` checks that every token the Tailwind config uses still
  exists and resolves to a hex colour.
