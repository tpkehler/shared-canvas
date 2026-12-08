/* Plays the recorded demonstration runs. Nothing is simulated here: every cell, message and belief shown
   comes from scenarios.js, which the project's canvas program wrote. */
(function () {
  "use strict";
  const ALL = window.SCENARIOS;
  const $ = (id) => document.getElementById(id);
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const SERIES = ["--s0", "--s1", "--s2", "--s3"];
  const LAYOUT = ["--l0", "--l1", "--l2"];
  const SUN_CORE = 6;

  const seeds = [...new Set(ALL.map((s) => s.seed))];
  let seed = seeds[0];
  let runs = [];            // the four scenarios of the chosen draw
  let chosen = 1;           // index of the scenario shown in detail
  let step = 0;             // actions played so far, the same for all four
  let playing = false;
  let last = 0, owed = 0;
  let pulses = [];          // message lines and fresh cells fading on the overlay

  function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /* One scenario's state at the current step: the grid and each agent's latest belief. */
  function fresh(run) {
    const palette = run.palette.map(rgb);
    const state = {
      run, palette,
      grid: new Uint8Array(run.width * run.height),
      image: new ImageData(run.width, run.height),
      belief: run.agents.map((a) => run.shore_rows.map((_, c) => (c === a.lean ? 0.5 : 0.25))),
      at: 0,
    };
    state.image.data.fill(255);
    state.buffer = document.createElement("canvas");
    state.buffer.width = run.width;
    state.buffer.height = run.height;
    return state;
  }

  function advance(state, to) {
    const { run, grid, image, palette } = state;
    if (to < state.at) {
      grid.fill(0);
      image.data.fill(255);
      state.belief = run.agents.map((a) => run.shore_rows.map((_, c) => (c === a.lean ? 0.5 : 0.25)));
      state.at = 0;
    }
    const index = Object.fromEntries(run.agents.map((a, i) => [a.name, i]));
    for (let k = state.at; k < to; k++) {
      const s = run.steps[k];
      for (const [x, y, colour] of s.writes) {
        const i = y * run.width + x;
        grid[i] = colour;
        image.data.set(palette[colour], i * 4);
      }
      state.belief[index[s.agent]] = s.belief;
    }
    state.at = to;
    state.buffer.getContext("2d").putImageData(image, 0, 0);
  }

  function live(state) {
    const favoured = state.belief.map((b) => b.indexOf(Math.max(...b)));
    const counts = favoured.reduce((m, f) => ((m[f] = (m[f] || 0) + 1), m), {});
    let suns = 0;
    for (const c of state.grid) if (c === SUN_CORE) suns++;
    const round = Math.floor(state.at / state.run.agents.length);
    const done = round > 0 ? state.run.rounds[round - 1] : null;
    return { agree: Math.max(...Object.values(counts)), suns, over: done ? done.over_peer : 0 };
  }

  /* ---------- building the page ---------- */

  let states = [];
  function load() {
    runs = ALL.filter((s) => s.seed === seed);
    states = runs.map(fresh);
    const cards = $("cards");
    cards.innerHTML = "";
    runs.forEach((run, i) => {
      const b = document.createElement("button");
      b.className = "card";
      b.setAttribute("aria-pressed", String(i === chosen));
      b.innerHTML =
        `<h3><span class="dot" style="background:var(${SERIES[i]})"></span>${run.title}</h3>` +
        `<canvas width="${run.width * 4}" height="${run.height * 4}" aria-label="Canvas: ${run.title}"></canvas>` +
        `<div class="stats"><div><b data-k="agree">–</b>of 16 agree</div>` +
        `<div><b data-k="suns">0</b>suns</div><div><b data-k="over">0</b>repaints of a peer</div></div>`;
      b.addEventListener("click", () => { chosen = i; pick(); draw(true); });
      cards.appendChild(b);
    });
    const run = runs[0];
    $("legend").innerHTML = run.shore_rows
      .map((r, c) => `<span><i style="background:var(${LAYOUT[c]})"></i>shore at row ${r}</span>`).join("");
    const grid = $("beliefs");
    grid.innerHTML = "";
    const order = [...run.agents].sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
    order.forEach((a) => {
      const d = document.createElement("div");
      d.className = "agent";
      d.dataset.name = a.name;
      d.innerHTML = `<div class="name"><span>${a.name}</span></div><div class="bars"><i></i><i></i><i></i></div>`;
      grid.appendChild(d);
    });
    $("scrub").max = run.steps.length;
    pick();
  }

  function pick() {
    [...$("cards").children].forEach((c, i) => c.setAttribute("aria-pressed", String(i === chosen)));
    $("h-detail").textContent = "Inside one scenario: " + runs[chosen].title.toLowerCase();
    $("detail-summary").textContent = runs[chosen].summary;
    $("ticker").innerHTML = "";
    tickerAt = -1;
    pulses = [];
  }

  /* ---------- drawing ---------- */

  let tickerAt = -1;
  function ticker(run, upTo) {
    const list = $("ticker");
    if (upTo < tickerAt) { list.innerHTML = ""; tickerAt = -1; }
    const from = Math.max(tickerAt + 1, upTo - 6);
    for (let k = from; k < upTo; k++) {
      const s = run.steps[k];
      if (!s.say) continue;
      const li = document.createElement("li");
      const heard = s.to.length ? `heard by ${s.to.length}` : "heard by no one";
      li.innerHTML = `<b>${s.agent}</b>${s.say} <span>(${heard})</span>`;
      list.appendChild(li);
      while (list.children.length > 5) list.removeChild(list.firstChild);
    }
    tickerAt = upTo - 1;
  }

  function overlay(run, now) {
    const o = $("overlay");
    const g = o.getContext("2d");
    const u = o.width / run.width;
    g.clearRect(0, 0, o.width, o.height);
    // the three shore heights the agents choose between
    run.shore_rows.forEach((row, c) => {
      g.fillStyle = css(LAYOUT[c]);
      g.fillRect(0, row * u - 2, 14, 4);
    });
    // where the agents stand
    const dim = "rgba(20,24,30,.55)";
    for (const a of run.agents) {
      g.beginPath();
      g.arc((a.at[0] + 0.5) * u, (a.at[1] + 0.5) * u, 3.2, 0, Math.PI * 2);
      g.fillStyle = "#fff"; g.fill();
      g.lineWidth = 1.5; g.strokeStyle = dim; g.stroke();
    }
    if (step > 0) {
      const s = run.steps[step - 1];
      const a = run.agents.find((x) => x.name === s.agent);
      const v = run.view;
      const x0 = Math.max(0, a.at[0] - v), y0 = Math.max(0, a.at[1] - v);
      const x1 = Math.min(run.width - 1, a.at[0] + v), y1 = Math.min(run.height - 1, a.at[1] + v);
      g.lineWidth = 2; g.strokeStyle = "rgba(20,24,30,.8)"; g.setLineDash([6, 4]);
      g.strokeRect(x0 * u + 1, y0 * u + 1, (x1 - x0 + 1) * u - 2, (y1 - y0 + 1) * u - 2);
      g.setLineDash([]);
      g.beginPath(); g.arc((a.at[0] + 0.5) * u, (a.at[1] + 0.5) * u, 5, 0, Math.PI * 2);
      g.fillStyle = css("--accent"); g.fill();
    }
    pulses = pulses.filter((p) => now - p.t < p.life);
    for (const p of pulses) {
      const f = (now - p.t) / p.life;
      if (p.kind === "line") {
        g.strokeStyle = `rgba(11,111,164,${0.9 * (1 - f)})`;
        g.lineWidth = 2.5;
        const ex = p.x0 + (p.x1 - p.x0) * Math.min(1, f * 2.2), ey = p.y0 + (p.y1 - p.y0) * Math.min(1, f * 2.2);
        g.beginPath(); g.moveTo(p.x0 * u, p.y0 * u); g.lineTo(ex * u, ey * u); g.stroke();
        g.beginPath(); g.arc(ex * u, ey * u, 4, 0, Math.PI * 2);
        g.fillStyle = `rgba(11,111,164,${1 - f})`; g.fill();
      } else {
        g.strokeStyle = `rgba(20,24,30,${0.7 * (1 - f)})`;
        g.lineWidth = 1;
        g.strokeRect(p.x * u + 0.5, p.y * u + 0.5, u - 1, u - 1);
      }
    }
  }

  function pulse(run, k, now) {
    const s = run.steps[k];
    const a = run.agents.find((x) => x.name === s.agent);
    for (const name of s.to) {
      const b = run.agents.find((x) => x.name === name);
      pulses.push({ kind: "line", t: now, life: 520, x0: a.at[0] + 0.5, y0: a.at[1] + 0.5, x1: b.at[0] + 0.5, y1: b.at[1] + 0.5 });
    }
    for (const [x, y] of s.writes) pulses.push({ kind: "cell", t: now, life: 380, x, y });
  }

  function chart() {
    const c = $("chart");
    const g = c.getContext("2d");
    const W = c.width, H = c.height, L = 34, R = 12, T = 10, B = 26;
    g.clearRect(0, 0, W, H);
    const n = runs[0].agents.length, rounds = runs[0].rounds.length;
    const X = (r) => L + (r / rounds) * (W - L - R);
    const Y = (v) => T + (1 - (v - 4) / (n - 4)) * (H - T - B);
    g.font = "12px ui-sans-serif, system-ui, sans-serif";
    g.fillStyle = css("--muted"); g.strokeStyle = css("--line"); g.lineWidth = 1;
    for (const v of [4, 8, 12, 16]) {
      g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke();
      g.textAlign = "right"; g.fillText(String(v), L - 6, Y(v) + 4);
    }
    for (const r of [0, 4, 8, 12, 16]) {
      g.textAlign = r === 0 ? "left" : r === rounds ? "right" : "center";
      g.fillText(r === 0 ? "start" : "round " + r, X(r), H - 8);
    }
    const now = step / n;
    runs.forEach((run, i) => {
      const start = Math.max(...Object.values(run.agents.reduce((m, a) => ((m[a.lean] = (m[a.lean] || 0) + 1), m), {})));
      const pts = [[0, start]].concat(run.rounds.map((r, k) => [k + 1, Math.round(r.agree * n)]));
      g.strokeStyle = css(SERIES[i]);
      g.lineWidth = i === chosen ? 3.5 : 2;
      g.globalAlpha = i === chosen ? 1 : 0.75;
      g.beginPath();
      let lastPt = pts[0];
      pts.forEach(([r, v], k) => {
        if (r > now + 1e-9) return;
        if (k === 0) g.moveTo(X(r), Y(v)); else g.lineTo(X(r), Y(v));
        lastPt = [r, v];
      });
      g.stroke();
      g.beginPath(); g.arc(X(lastPt[0]), Y(lastPt[1]), i === chosen ? 4.5 : 3, 0, Math.PI * 2);
      g.fillStyle = css(SERIES[i]); g.fill();
      g.globalAlpha = 1;
    });
  }

  function draw(force) {
    const cards = [...$("cards").children];
    states.forEach((state, i) => {
      if (state.at !== step || force) advance(state, step);
      const cv = cards[i].querySelector("canvas");
      const g = cv.getContext("2d");
      g.imageSmoothingEnabled = false;
      g.drawImage(state.buffer, 0, 0, cv.width, cv.height);
      const m = live(state);
      cards[i].querySelector('[data-k="agree"]').textContent = m.agree;
      cards[i].querySelector('[data-k="suns"]').textContent = m.suns;
      cards[i].querySelector('[data-k="over"]').textContent = m.over;
    });
    const state = states[chosen], run = state.run;
    const big = $("big").getContext("2d");
    big.imageSmoothingEnabled = false;
    big.drawImage(state.buffer, 0, 0, 640, 640);
    const active = step > 0 ? run.steps[step - 1].agent : null;
    const index = Object.fromEntries(run.agents.map((a, i) => [a.name, i]));
    for (const box of $("beliefs").children) {
      const b = state.belief[index[box.dataset.name]];
      box.classList.toggle("active", box.dataset.name === active);
      [...box.querySelectorAll(".bars i")].forEach((bar, c) => (bar.style.height = Math.round(b[c] * 100) + "%"));
    }
    ticker(run, step);
    chart();
    const n = run.agents.length;
    const round = Math.min(run.rounds.length, Math.floor((step - 1) / n) + 1);
    $("clock").textContent = step === 0 ? "Before the first action"
      : step >= run.steps.length ? `End of round ${run.rounds.length}` : `Round ${round} of ${run.rounds.length}`;
    $("scrub").value = step;
  }

  /* ---------- playback ---------- */

  function setPlaying(on) {
    playing = on;
    $("play").textContent = on ? "Pause" : step >= runs[0].steps.length ? "Play again" : "Play";
    $("play").setAttribute("aria-pressed", String(on));
    if (on) { last = performance.now(); owed = 0; requestAnimationFrame(frame); }
  }

  function frame(now) {
    const total = runs[0].steps.length;
    if (playing) {
      owed += ((now - last) / 1000) * Number($("speed").value);
      last = now;
      let moved = false;
      while (owed >= 1 && step < total) {
        pulse(runs[chosen], step, now);
        step++; owed -= 1; moved = true;
      }
      if (moved) draw(false);
      if (step >= total) setPlaying(false);
    }
    overlay(runs[chosen], now);
    if (playing || pulses.length) requestAnimationFrame(frame);
  }

  $("play").addEventListener("click", () => {
    if (!playing && step >= runs[0].steps.length) { step = 0; draw(true); }
    setPlaying(!playing);
  });
  $("restart").addEventListener("click", () => { step = 0; pulses = []; draw(true); overlay(runs[chosen], performance.now()); setPlaying(true); });
  $("scrub").addEventListener("input", (e) => {
    setPlaying(false);
    step = Number(e.target.value);
    pulses = [];
    draw(true);
    overlay(runs[chosen], performance.now());
  });
  seeds.forEach((s, i) => {
    const o = document.createElement("option");
    const counts = ALL.find((r) => r.seed === s).agents.reduce((m, a) => ((m[a.lean] = (m[a.lean] || 0) + 1), m), [0, 0, 0]);
    o.value = s;
    o.textContent = `Draw ${i + 1}: ${counts.join(", ")} agents per shore`;
    $("draw").appendChild(o);
  });
  $("draw").addEventListener("change", (e) => {
    seed = Number(e.target.value);
    step = 0;
    load();
    draw(true);
    overlay(runs[chosen], performance.now());
    setPlaying(!matchMedia("(prefers-reduced-motion: reduce)").matches);
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { draw(true); overlay(runs[chosen], performance.now()); });

  load();
  draw(true);
  overlay(runs[chosen], performance.now());
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(true);
})();
