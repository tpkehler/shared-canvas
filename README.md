# Shared Canvas site

A static site that replays recorded runs: sixteen agents, each seeing a small part of one canvas, paint a waterside scene together.

- `index.html`, `runs-app.js`, `runs.js`: runs of the language-model agents, replayed action by action from the runs' own logs. They are test runs of single groups on provisional settings, not results. `runs.js` is written by the project's export; do not edit by hand.
- `demo.html`, `app.js`, `scenarios.js`: the earlier demonstration scenarios. Their agents follow a fixed rule and read each other's messages without error; no language model is involved. They are illustrations, not results.
- `style.css`: both pages.

To view locally:

    python3 -m http.server 8931

then open http://localhost:8931.
