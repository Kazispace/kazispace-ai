# Design tokens (copy)

`tokens.resolved.json` is a copy of `tokens/build/tokens.resolved.json` from the
**kazispace-ui** repository, the design source of truth for every frontend.
`tailwind.config.ts` reads its colour values from this file instead of hard-coding hex.

- **Source:** kazispace-ui branch `claude/kazi-1588-content-width` @ `20f41d3` (Kazispace/kazispace-ui#143, tokens 0.6:
  `size.content` 960px, D60). Once #143 merges, this line names its merge commit (the file is unchanged by the merge).
  SHA-256 of the file: `eafc3e31af1be3b6fa2e6c56483bd762d3cc6999e6f3dfc148b40b4230b16b10`.
  ❌ Former: kazispace-ui `main` @ `969c174` (#126, tokens 0.5).
- **To update:** copy the file again from kazispace-ui (never edit it by hand), update the
  source line and hash above and `SOURCE_SHA256` in `tokens.test.ts`, then run `npm test`. `tokens.test.ts` checks that every token the Tailwind config uses still
  exists and resolves to a hex colour.
