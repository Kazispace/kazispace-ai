# Design tokens (copy)

`tokens.resolved.json` is a copy of `tokens/build/tokens.resolved.json` from the
**kazispace-ui** repository, the design source of truth for every frontend.
`tailwind.config.ts` reads its colour values from this file instead of hard-coding hex.

- **Source:** kazispace-ui branch `claude/kazi-1552-tab-bar-dark` @ `d7cef21` (Kazispace/kazispace-ui#126; tokens 0.5: the
  mobile tab bar in Radio's dark bar colour, D54). SHA-256 of the file:
  `a75c849a5773287775d8fe4f887b3485d46fb915291e4f3d6196eace3228648b`.
  Once #126 is merged this line names the `main` merge commit instead; the file and its hash stay the same.
- **To update:** copy the file again from kazispace-ui (never edit it by hand), update the
  source line and hash above and `SOURCE_SHA256` in `tokens.test.ts`, then run `npm test`. `tokens.test.ts` checks that every token the Tailwind config uses still
  exists and resolves to a hex colour.
