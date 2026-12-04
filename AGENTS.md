# Agent entry point — roomit

`app.js`, `index.html`, and `ear-output.js` contain the browser prototype; `test/` covers its static contracts. Read [README.md](README.md) for project scope.

## Verify locally

Use Node.js 20+ from a clean checkout. Run only the fixture commands below; report the exact revision, results and any skips. For optional browser inspection, use `npm start` with synthetic content and follow the loopback URL in README.

```sh
npm test
```

## Boundaries

Use the local synthetic conversation only. Test success does not establish browser usability or health or learning outcomes. Do not introduce live microphone capture, speech recognition, external advice or real transcripts.
