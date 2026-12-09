/* Plays the recorded runs of the experiment's agents. Nothing is simulated here: every cell, move, message and
   belief shown comes from runs.js, which the project's export wrote from the runs' own logs. */
(function () {
  "use strict";
  const DATA = window.RUNS;
  const runs = DATA.runs;
  const $ = (id) => document.getElementById(id);
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const SERIES = ["#0b6fa4", "#b45309", "#6b7280", "#7c3aed", "#0f766e"];
  const LAYOUT = ["--l0", "--l1", "--l2"];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  let chosen = 0;
  let step = 0;             // actions played so far, the same for all groups
  let playing = false;
  let last = 0, owed = 0;
  let pulses = [];
  const total = Math.max(...runs.map((r) => r.steps.length));

  function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function reset(state) {
    const run = state.run;
    state.grid.fill(0);
    state.image.data.fill(255);
    state.belief = Object.fromEntries(run.agents.map((a) => [a.name, a.belief]));
    state.pos = Object.fromEntries(run.agents.map((a) => [a.name, a.at.slice()]));
    state.failed = 0; state.moves = 0; state.at = 0;
  }

  function fresh(run) {
    const state = {
      run, palette: run.palette.map(rgb),
      grid: new Uint8Array(run.width * run.height),
      image: new ImageData(run.width, run.height),
    };
    state.buffer = document.createElement("canvas");
    state.buffer.width = run.width;
    state.buffer.height = run.height;
    reset(state);
    return state;
  }

  /* Brings one group's state to the given step, or to the end of what was recorded for it. */
  function advance(state, to) {
    const run = state.run;
    to = Math.min(to, run.steps.length);
    if (to < state.at) reset(state);
    for (let k = state.at; k < to; k++) {
      const s = run.steps[k];
      for (const [x, y, colour] of s.writes) {
        const i = y * run.width + x;
        state.grid[i] = colour;
        state.image.data.set(state.palette[colour], i * 4);
        state.image.data[i * 4 + 3] = 255;
      }
      if (s.belief) state.belief[s.agent] = s.belief;
      if (s.move) { state.pos[s.agent] = s.move.slice(); state.moves++; }
      if (s.failed) state.failed++;
    }
    state.at = to;
    state.buffer.getContext("2d").putImageData(state.image, 0, 0);
  }

  const states = runs.map(fresh);

  /* ---------- building the page ---------- */

  function build() {
    $("updated").textContent = "Last updated " + DATA.updated + ". Reload the page for newer rounds.";
    const cards = $("cards");
    runs.forEach((run, i) => {
      const b = document.createElement("button");
      b.className = "card";
      b.innerHTML =
        `<h3><span class="dot" style="background:${SERIES[i]}"></span>${esc(run.title)}</h3>` +
        `<canvas width="${run.width * 4}" height="${run.height * 4}" aria-label="Canvas: ${esc(run.title)}"></canvas>` +
        `<div class="stats four"><div><b data-k="fit">–</b>fit one layout</div><div><b data-k="suns">–</b>suns</div>` +
        `<div><b data-k="failed">0</b>failed turns</div><div><b data-k="moves">0</b>moves</div></div>` +
        `<p class="progress" data-k="progress"></p>`;
      b.addEventListener("click", () => { chosen = i; pick(); draw(true); overlay(performance.now()); });
      cards.appendChild(b);
    });
    $("legend").innerHTML = runs[0].layouts
      .map((name, c) => `<span><i style="background:var(${LAYOUT[c]})"></i>${esc(name)}</span>`).join("");
    $("scrub").max = total;
    pick();
  }

  function pick() {
    const run = runs[chosen];
    [...$("cards").children].forEach((c, i) => c.setAttribute("aria-pressed", String(i === chosen)));
    $("h-detail").textContent = "Inside one group: " + run.title;
    $("detail-summary").textContent = run.summary;
    const bayes = run.kind === "bayesian";
    $("h-beliefs").textContent = bayes ? "What each agent believes" : "Where each agent stands";
    $("beliefs-note").textContent = bayes
      ? "One box per agent, in the order they started. Three bars: how strongly it favours each shore height. The numbers are where it stands now."
      : "One box per agent, in the order they started, with where it stands now. These agents keep no belief outside the language model, so there are no bars to show.";
    $("legend").style.display = bayes ? "" : "none";
    const grid = $("beliefs");
    grid.innerHTML = "";
    [...run.agents].sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]).forEach((a) => {
      const d = document.createElement("div");
      d.className = "agent" + (bayes ? "" : " none");
      d.dataset.name = a.name;
      d.innerHTML = `<div class="name"><span>${a.name}</span><span class="where"></span></div><div class="bars"><i></i><i></i><i></i></div>`;
      grid.appendChild(d);
    });
    $("ticker").innerHTML = "";
    tickerAt = -1;
    pulses = [];
  }

  /* ---------- drawing ---------- */

  let tickerAt = -1;
  function ticker(run, upTo) {
    const list = $("ticker");
    upTo = Math.min(upTo, run.steps.length);
    if (upTo - 1 < tickerAt) { list.innerHTML = ""; tickerAt = -1; }
    for (let k = Math.max(tickerAt + 1, upTo - 12); k < upTo; k++) {
      const s = run.steps[k];
      if (!s.say) continue;
      const li = document.createElement("li");
      const heard = s.to.length ? `heard by ${s.to.length}` : "heard by no one";
      li.innerHTML = `<b>${s.agent}</b>${esc(s.say)} <span>(${heard})</span>`;
      list.appendChild(li);
      while (list.children.length > 4) list.removeChild(list.firstChild);
    }
    tickerAt = upTo - 1;
  }

  function acting(state) {
    const run = state.run, box = $("acting");
    if (state.at === 0) { box.innerHTML = "<p>Nothing has happened yet.</p>"; return; }
    const s = run.steps[state.at - 1];
    const lines = [`<p><b>${s.agent}</b> at (${s.at[0]}, ${s.at[1]})</p>`];
    if (s.failed) {
      lines.push(`<p class="failed">The turn failed and nothing was painted: ${esc(s.failed)}.</p>`);
    } else {
      const did = [`painted ${s.writes.length} cell${s.writes.length === 1 ? "" : "s"}`];
      if (s.unchanged) did.push(`repainted ${s.unchanged} that were already that colour`);
      did.push(s.move ? `moved to (${s.move[0]}, ${s.move[1]})` : "stayed where it was");
      lines.push(`<p>It ${did.join(", ")}.</p>`);
      lines.push(`<p>${run.kind === "bayesian" ? "Its code was" : "Its stated reason:"} ${esc(s.why)}</p>`);
    }
    box.innerHTML = lines.join("");
  }

  function overlay(now) {
    const state = states[chosen], run = state.run;
    const o = $("overlay");
    const g = o.getContext("2d");
    const u = o.width / run.width;
    g.clearRect(0, 0, o.width, o.height);
    run.shore_rows.forEach((row, c) => {
      g.fillStyle = css(LAYOUT[c]);
      g.fillRect(0, row * u - 2, 14, 4);
    });
    const active = state.at > 0 && step <= run.steps.length ? run.steps[state.at - 1] : null;
    for (const a of run.agents) {
      const p = state.pos[a.name];
      g.beginPath();
      g.arc((p[0] + 0.5) * u, (p[1] + 0.5) * u, 3.2, 0, Math.PI * 2);
      g.fillStyle = "#fff"; g.fill();
      g.lineWidth = 1.5; g.strokeStyle = "rgba(20,24,30,.55)"; g.stroke();
    }
    if (active) {
      const at = active.at, v = run.view;
      const x0 = Math.max(0, at[0] - v), y0 = Math.max(0, at[1] - v);
      const x1 = Math.min(run.width - 1, at[0] + v), y1 = Math.min(run.height - 1, at[1] + v);
      g.lineWidth = 2; g.strokeStyle = active.failed ? "rgba(180,35,24,.9)" : "rgba(20,24,30,.8)"; g.setLineDash([6, 4]);
      g.strokeRect(x0 * u + 1, y0 * u + 1, (x1 - x0 + 1) * u - 2, (y1 - y0 + 1) * u - 2);
      g.setLineDash([]);
      const p = state.pos[active.agent];
      g.beginPath(); g.arc((p[0] + 0.5) * u, (p[1] + 0.5) * u, 5, 0, Math.PI * 2);
      g.fillStyle = active.failed ? "#b42318" : css("--accent"); g.fill();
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

  /* Message lines and fresh cells for the action about to be played, at the positions held before it. */
  function pulse(k, now) {
    const state = states[chosen], run = state.run;
    if (k >= run.steps.length) return;
    const s = run.steps[k];
    for (const name of s.to) {
      const b = state.pos[name];
      pulses.push({ kind: "line", t: now, life: 700, x0: s.at[0] + 0.5, y0: s.at[1] + 0.5, x1: b[0] + 0.5, y1: b[1] + 0.5 });
    }
    for (const [x, y] of s.writes) pulses.push({ kind: "cell", t: now, life: 500, x, y });
  }

  function chart() {
    const c = $("chart");
    const g = c.getContext("2d");
    const W = c.width, H = c.height, L = 40, R = 12, T = 10, B = 26;
    g.clearRect(0, 0, W, H);
    const n = runs[0].agents.length, rounds = runs[0].rounds_planned;
    const X = (r) => L + (r / rounds) * (W - L - R);
    const Y = (v) => T + (1 - v) * (H - T - B);
    g.font = "12px ui-sans-serif, system-ui, sans-serif";
    g.fillStyle = css("--muted"); g.strokeStyle = css("--line"); g.lineWidth = 1;
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke();
      g.textAlign = "right"; g.fillText(Math.round(v * 100) + "%", L - 6, Y(v) + 4);
    }
    for (const r of [1, 4, 8, 12, 16]) {
      g.textAlign = r === rounds ? "right" : "center";
      g.fillText("round " + r, X(r), H - 8);
    }
    const now = step / n;
    runs.forEach((run, i) => {
      const pts = run.rounds.map((r, k) => [k + 1, r.fit]).filter(([r]) => r <= now + 1e-9);
      if (!pts.length) return;
      g.strokeStyle = SERIES[i]; g.fillStyle = SERIES[i];
      g.lineWidth = i === chosen ? 3.5 : 2;
      g.globalAlpha = i === chosen ? 1 : 0.7;
      g.beginPath();
      pts.forEach(([r, v], k) => (k === 0 ? g.moveTo(X(r), Y(v)) : g.lineTo(X(r), Y(v))));
      g.stroke();
      const end = pts[pts.length - 1];
      g.beginPath(); g.arc(X(end[0]), Y(end[1]), i === chosen ? 4.5 : 3, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    });
  }

  function draw(force) {
    const cards = [...$("cards").children];
    states.forEach((state, i) => {
      const run = state.run, n = run.agents.length;
      if (state.at !== Math.min(step, run.steps.length) || force) advance(state, step);
      const cv = cards[i].querySelector("canvas");
      const g = cv.getContext("2d");
      g.imageSmoothingEnabled = false;
      g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(state.buffer, 0, 0, cv.width, cv.height);
      const done = Math.floor(state.at / n);
      const r = done > 0 ? run.rounds[done - 1] : null;
      const set = (k, v) => (cards[i].querySelector(`[data-k="${k}"]`).textContent = v);
      set("fit", r ? Math.round(r.fit * 100) + "%" : "–");
      set("suns", r ? r.suns : "–");
      set("failed", state.failed);
      set("moves", state.moves);
      const short = run.rounds.length < run.rounds_planned;
      const ended = step >= run.steps.length;
      cards[i].classList.toggle("waiting", short && ended && step > run.steps.length);
      set("progress", short ? `Still running: ${run.rounds.length} of ${run.rounds_planned} rounds recorded` : "");
    });
    const state = states[chosen], run = state.run;
    const big = $("big").getContext("2d");
    big.imageSmoothingEnabled = false;
    big.fillStyle = "#fff"; big.fillRect(0, 0, 640, 640);
    big.drawImage(state.buffer, 0, 0, 640, 640);
    const active = state.at > 0 ? run.steps[state.at - 1].agent : null;
    for (const box of $("beliefs").children) {
      const name = box.dataset.name, b = state.belief[name], p = state.pos[name];
      box.classList.toggle("active", name === active);
      box.querySelector(".where").textContent = `${p[0]}, ${p[1]}`;
      if (b) [...box.querySelectorAll(".bars i")].forEach((bar, c) => (bar.style.height = Math.round(b[c] * 100) + "%"));
    }
    acting(state);
    ticker(run, step);
    chart();
    const n = run.agents.length, planned = run.rounds_planned;
    const round = Math.min(planned, Math.floor((step - 1) / n) + 1);
    $("clock").textContent = step === 0 ? "Before the first action"
      : step >= total ? `End of what is recorded (round ${Math.ceil(total / n)} of ${planned})` : `Round ${round} of ${planned}`;
    $("scrub").value = step;
  }

  /* ---------- playback ---------- */

  function setPlaying(on) {
    playing = on;
    $("play").textContent = on ? "Pause" : step >= total ? "Play again" : "Play";
    $("play").setAttribute("aria-pressed", String(on));
    if (on) { last = performance.now(); owed = 0; requestAnimationFrame(frame); }
  }

  function frame(now) {
    if (playing) {
      owed += ((now - last) / 1000) * Number($("speed").value);
      last = now;
      let moved = false;
      while (owed >= 1 && step < total) {
        pulse(step, now);
        step++; owed -= 1; moved = true;
      }
      if (moved) draw(false);
      if (step >= total) setPlaying(false);
    }
    overlay(now);
    if (playing || pulses.length) requestAnimationFrame(frame);
  }

  $("play").addEventListener("click", () => {
    if (!playing && step >= total) { step = 0; draw(true); }
    setPlaying(!playing);
  });
  $("restart").addEventListener("click", () => { step = 0; pulses = []; draw(true); overlay(performance.now()); setPlaying(true); });
  $("scrub").addEventListener("input", (e) => {
    setPlaying(false);
    step = Number(e.target.value);
    pulses = [];
    draw(true);
    overlay(performance.now());
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { draw(true); overlay(performance.now()); });

  build();
  draw(true);
  overlay(performance.now());
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(true);
})();
