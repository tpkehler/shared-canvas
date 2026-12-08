# Shared Canvas demonstration site

A static page that replays recorded demonstration runs: sixteen agents, each seeing a small part of one canvas, paint a waterside scene together under four ways of weighing what their neighbours tell them.

The runs are illustrations, not experimental results. The agents follow a fixed rule and read each other's messages without error; no language model is involved.

- `index.html`, `style.css`, `app.js`: the page.
- `scenarios.js`: the recorded runs, written by the project's canvas program. Do not edit by hand.

To view locally:

    python3 -m http.server 8931

then open http://localhost:8931.
