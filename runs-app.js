/* Plays the recorded runs of the experiment's agents. Nothing is simulated here: every cell, move, message and
   belief shown comes from runs.js, which the project's export wrote from the runs' own logs. */
(function () {
  "use strict";
  const DATA = window.RUNS;
  const runs = DATA.runs;
  const $ = (id) => document.getElementById(id);
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const SERIES = ["#0b6fa4", "#b45309"];
  const LAYOUT = ["--l0", "--l1", "--l2", "--l3", "--l4", "--l5"];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const byId = Object.fromEntries(runs.map((r, i) => [r.id, i]));

  /* For an experiment composed on the builder page: every two of its groups side by side, a Bayesian group beside a
     prompted group first. Nothing was predicted for these, and the page says so. */
  function composedPairs() {
    const out = [];
    const short = (r) => r.title.replace(" agents: ", ", ");
    for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++) {
      const a = runs[i], b = runs[j];
      out.push({ ids: [a.id, b.id], mixed: a.kind !== b.kind, name: `${short(a)} · ${short(b)}`,
        look: `Two groups on the same canvas, start and task. Left: ${a.title}. ${a.summary} Right: ${b.title}. ${b.summary} ` +
          "Watch the line under each canvas, which says whether the group has one picture.",
        predicted: "No prediction was written for this experiment before it ran." });
    }
    out.sort((p, q) => Number(q.mixed) - Number(p.mixed));
    if (!out.length) out.push({ ids: [runs[0].id], name: short(runs[0]), look: `${runs[0].title}. ${runs[0].summary}`,
      predicted: "No prediction was written for this experiment before it ran." });
    return out;
  }

  /* The comparisons offered, each a pair of groups, what to look for, and what was predicted before the runs. */
  const PAIRS = DATA.experiment ? composedPairs() : [
    { ids: ["counted", "told-to-use"], name: "Same task, two kinds of agent: use what neighbours say",
      look: "Both groups have the same canvas, the same divided start, the same language model and the same task, and both are to use what their neighbours say. On the left, Bayesian agents: code keeps each agent's belief and counts each report. On the right, prompted agents: one instruction, and the language model does the rest. Watch the line under each canvas, which says whether the group has one picture, and notice what you can see on each side: belief and what was counted on the left, only paint and words on the right.",
      predicted: "Predicted beforehand for the Bayesian group: it settles on the high shore, which two agents saw against one. For the prompted group no direction was predicted: whether it settles at all, and on which shore, was the open question." },
    { ids: ["not-counted", "told-to-disregard"], name: "Same task, two kinds of agent: do not use what neighbours say",
      look: "The same task again, with both groups set not to use what neighbours say. On the left, Bayesian agents read every message and their code gives it no weight; the record shows each one read and not counted. On the right, prompted agents are told in one sentence to disregard the messages; nothing records whether they did. Watch whether either group comes to one picture without using its neighbours, and whether the two stay divided in the same way.",
      predicted: "Predicted beforehand for the Bayesian group: it stays split, with both shores still on the canvas at the end. For the prompted group: it does not differ reliably from the prompted group told to use messages." },
    { ids: ["counted", "not-counted"], name: "Does counting what neighbours say matter?",
      look: "Both groups are Bayesian agents and hear the same kind of messages. On the left each report moves the listener's belief; on the right it is read and given no weight. Watch the belief bar: does the left group come to one shore while the right group stays divided?",
      predicted: "Predicted beforehand: the counting group settles on the high shore, which two agents saw against one; the group that does not count stays split, with both shores still on the canvas at the end." },
    { ids: ["counted", "partly-counted"], name: "Full weight or half?",
      look: "The same Bayesian agents, giving a neighbour's report full weight on the left and half on the right. Watch how many rounds each takes to come to one shore, and how much gets painted over on the way.",
      predicted: "Predicted beforehand: half weight ends on the same shore as full weight, no sooner and with no less repainting." },
    { ids: ["told-to-use", "told-to-disregard"], name: "Does one sentence of instruction do the same job?",
      look: "Both groups are prompted agents. The only difference is one sentence: take what the other painters say into account, or disregard it. There is no belief bar, because nothing outside the language model holds one. Watch the paint: do the two groups behave differently at all?",
      predicted: "Predicted beforehand: the two prompted groups do not differ reliably in the shore they take or in when they settle." },
  ].filter((p) => p.ids.every((id) => id in byId));

  let pair = 0;
  let chosen = byId[PAIRS[0].ids[0]];
  let step = 0;             // actions played so far, the same for all groups
  let playing = false;
  let last = 0, owed = 0;
  let pulses = [];
  let total = 0;
  const shown = () => PAIRS[pair].ids.map((id) => byId[id]);

  function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function put(state, x, y, colour) {
    const i = y * state.run.width + x;
    state.grid[i] = colour;
    state.image.data.set(state.palette[colour], i * 4);
    state.image.data[i * 4 + 3] = 255;
  }

  function reset(state) {
    const run = state.run;
    state.grid.fill(0);
    state.image.data.fill(255);
    for (const [x, y, colour] of run.seeded) put(state, x, y, colour);
    state.belief = Object.fromEntries(run.agents.map((a) => [a.name, a.belief]));
    state.pos = Object.fromEntries(run.agents.map((a) => [a.name, a.at.slice()]));
    state.failed = 0; state.at = 0;
  }

  /* The stretches painted before the first turn, as boxes, each with the layout whose shore row it ends on. */
  function stretches(run) {
    const boxes = [];
    const cells = run.seeded.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [x, y] of cells) {
      const b = boxes.find((q) => x <= q.x1 + 1 && y >= q.y0 - 1 && y <= q.y1 + 1);
      if (b) { b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); }
      else boxes.push({ x0: x, x1: x, y0: y, y1: y });
    }
    for (const b of boxes) b.layout = run.shore_rows.indexOf(b.y1);
    return boxes;
  }

  function fresh(run) {
    const state = {
      run, palette: run.palette.map(rgb), boxes: stretches(run),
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
      for (const [x, y, colour] of s.writes) put(state, x, y, colour);
      if (s.belief) state.belief[s.agent] = s.belief;
      if (s.move) state.pos[s.agent] = s.move.slice();
      if (s.failed) state.failed++;
    }
    state.at = to;
    state.buffer.getContext("2d").putImageData(state.image, 0, 0);
  }

  const states = runs.map(fresh);

  /* How many agents favour each layout now, from the beliefs as they stand: an agent counts for a layout only
     when it is strictly its most probable one. Bayesian groups only. */
  function favouring(state) {
    const count = state.run.layouts.map(() => 0);
    for (const a of state.run.agents) {
      const b = state.belief[a.name];
      if (!b) return null;
      const top = Math.max(...b);
      const best = b.map((v, i) => [v, i]).filter(([v]) => Math.abs(v - top) < 1e-9);
      if (best.length === 1) count[best[0][1]]++;
    }
    return count;
  }

  /* A bar of agents by side. Each part is [layouts, count]: one layout is a plain colour, two layouts (paint that
     fits both equally and rules the third out) is striped in both colours, and no layout is grey. */
  function bar(parts) {
    const order = (p) => (p[0].length ? p[0][0] * 10 + p[0].length : 99);
    return parts.filter((p) => p[1]).sort((a, b) => order(a) - order(b)).map(([which, c]) => {
      if (!which.length) return `<i class="none" style="flex:${c}" title="fits every shore, or no shore painted">${c}</i>`;
      const cols = which.map((i) => `var(${LAYOUT[i]})`);
      const bg = cols.length === 1 ? cols[0]
        : `repeating-linear-gradient(135deg, ${cols.map((col, k) => `${col} ${k * 7}px ${(k + 1) * 7}px`).join(", ")})`;
      return `<i style="flex:${c};background:${bg}" title="${esc(which.map((i) => runs[0].layouts[i]).join(" or "))}">${c}</i>`;
    }).join("");
  }

  /* ---------- building the page ---------- */

  /* What was asked for, in words, from the description the experiment was composed from. */
  function asked() {
    const e = DATA.experiment, sp = e.spec;
    document.title = "Shared Canvas: " + e.title;
    $("x-title").textContent = e.title;
    const sides = {};
    sp.seeded.forEach((t) => (sides[t.shore] = (sides[t.shore] || 0) + 1));
    const start = sp.seeded.length
      ? Object.entries(sides).map(([r, n]) => `${n} agent${n === 1 ? "" : "s"} start${n === 1 ? "s" : ""} with the shore at row ${r} in view`).join("; ")
      : "a blank canvas";
    const reach = e.reaches === "nobody" ? "nobody: messages are written and reach no one"
      : e.reaches === "everyone" ? "every other agent" : `agents within ${sp.radius} cells of the speaker`;
    $("x-asked").innerHTML =
      `<p><b>Picture:</b> ${sp.shores.length} possible pictures, with the shore at row ${sp.shores.join(", ")}; ` +
      `${e.strips.length ? esc(e.strips.join(", ")) + " above the water" : "water only"}; ${sp.sun ? "one sun" : "no sun"}.</p>` +
      `<p><b>Start:</b> ${esc(start)}.</p><p><b>Messages reach:</b> ${reach}.</p>` +
      `<p><b>Groups:</b> ${runs.map((r) => esc(r.title)).join("; ")}` +
      `${runs.length < e.groups.length ? ` (${e.groups.length - runs.length} more asked for, with no round recorded yet)` : ""}. <b>Rounds asked for:</b> ${sp.rounds}.</p>` +
      `<p><a href="build.html#${encodeURIComponent(e.code)}">Open these choices in the builder</a> to change them and ask for another run.</p>`;
  }

  function build() {
    if (DATA.experiment) asked();
    $("updated").textContent = "Last updated " + DATA.updated + ". Reload the page for newer rounds.";
    const tabs = $("pairs");
    PAIRS.forEach((p, i) => {
      const b = document.createElement("button");
      b.textContent = p.name;
      b.setAttribute("role", "tab");
      b.addEventListener("click", () => { pair = i; chosen = shown()[0]; choosePair(); draw(true); overlay(performance.now()); });
      tabs.appendChild(b);
    });
    $("legend").innerHTML = runs[0].layouts
      .map((name, c) => `<span><i style="background:var(${LAYOUT[c]})"></i>${esc(name)}</span>`).join("") +
      `<span><i style="background:repeating-linear-gradient(135deg, var(--l0) 0 4px, var(--l1) 4px 8px)"></i>stripes: fits two shores equally</span>` +
      `<span><i class="none"></i>fits every shore, or none</span>`;
    choosePair();
  }

  function choosePair() {
    const p = PAIRS[pair];
    [...$("pairs").children].forEach((b, i) => b.setAttribute("aria-selected", String(i === pair)));
    $("pair-look").textContent = p.look;
    $("pair-predicted").textContent = p.predicted;
    total = Math.max(...shown().map((i) => runs[i].steps.length));
    if (step > total) step = total;
    $("scrub").max = total;
    const cards = $("cards");
    cards.innerHTML = "";
    shown().forEach((i, slot) => {
      const run = runs[i], bayes = run.kind === "bayesian";
      const b = document.createElement("button");
      b.className = "card";
      b.dataset.run = i;
      b.innerHTML =
        `<h3><span class="dot" style="background:${SERIES[slot]}"></span>${esc(run.title)}</h3>` +
        `<canvas width="${run.width * 6}" height="${run.height * 6}" aria-label="Canvas: ${esc(run.title)}"></canvas>` +
        `<div class="meter"><span>What each agent's paint fits, last full round</span><div class="split" data-k="painting"></div></div>` +
        `<div class="meter"><span>Believing in</span>` +
        (bayes ? `<div class="split" data-k="believing"></div>`
               : `<div class="split unseen">cannot be observed: the belief is inside the language model</div>`) + `</div>` +
        `<div class="stats four"><div><b data-k="left">–</b>${DATA.experiment ? "seeded cells left, each seeded shore" : "seeded cells left, high / low"}</div><div><b data-k="repainted">–</b>cells painted over</div>` +
        `<div><b data-k="suns">–</b>suns</div><div><b data-k="failed">0</b>failed turns</div></div>` +
        `<p class="verdict" data-k="verdict"></p>` +
        `<p class="progress" data-k="progress"></p>`;
      b.addEventListener("click", () => { chosen = i; pick(); draw(true); overlay(performance.now()); });
      cards.appendChild(b);
    });
    pick();
  }

  function pick() {
    const run = runs[chosen];
    [...$("cards").children].forEach((c) => c.setAttribute("aria-pressed", String(Number(c.dataset.run) === chosen)));
    $("h-detail").textContent = "Inside one group: " + run.title;
    $("detail-summary").textContent = run.summary + " Click the other canvas above to look inside that group.";
    const bayes = run.kind === "bayesian";
    $("h-beliefs").textContent = bayes ? "What each agent believes" : "Where each agent stands";
    $("beliefs-note").textContent = bayes
      ? `One box per agent, in the order they started. ${run.layouts.length} bars: how strongly it believes in each shore height, as its code holds it now.`
      : "One box per agent, in the order they started, with where it stands now. A prompted agent keeps no belief outside the language model, so there are no bars to show.";
    const grid = $("beliefs");
    grid.innerHTML = "";
    [...run.agents].sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]).forEach((a) => {
      const d = document.createElement("div");
      d.className = "agent" + (bayes ? "" : " none");
      d.dataset.name = a.name;
      d.innerHTML = `<div class="name"><span>${a.name}</span><span class="where"></span></div><div class="bars">${run.layouts.map(() => "<i></i>").join("")}</div>`;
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

  /* What a Bayesian agent's code did with the statements it read this turn, in words. */
  function reading(s) {
    if (!s.read.length) return "It had no messages to read.";
    const counted = s.read.filter((r) => r[1]).length;
    const why = {};
    for (const r of s.read) if (!r[1]) why[r[2] || "no reason recorded"] = (why[r[2] || "no reason recorded"] || 0) + 1;
    const rest = Object.entries(why).map(([k, n]) => `${n} ${k}`).join("; ");
    return `It read ${s.read.length} statement${s.read.length === 1 ? "" : "s"} from neighbours and counted ${counted}.` +
      (rest ? ` Not counted: ${rest}.` : "");
  }

  function acting(state) {
    const run = state.run, box = $("acting"), bayes = run.kind === "bayesian";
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
      lines.push(`<p>${bayes ? "Its code was" : "Its stated reason:"} ${esc(s.why)}</p>`);
    }
    if (bayes && s.read) lines.push(`<p class="trace">${esc(reading(s))}</p>`);
    if (!bayes) lines.push(`<p class="trace">What it did with its neighbours' messages is not recorded anywhere. Its stated reason is all there is.</p>`);
    box.innerHTML = lines.join("");
  }

  function outlines(g, state, u, width) {
    g.lineWidth = width;
    for (const b of state.boxes) {
      g.strokeStyle = b.layout >= 0 ? css(LAYOUT[b.layout]) : css("--muted");
      g.strokeRect(b.x0 * u - 1, b.y0 * u - 1, (b.x1 - b.x0 + 1) * u + 2, (b.y1 - b.y0 + 1) * u + 2);
    }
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
    outlines(g, state, u, 2);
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
    const n = runs[0].agents.length;
    const rounds = Math.max(2, Math.ceil(total / n));
    const X = (r) => L + (r / rounds) * (W - L - R);
    const Y = (v) => T + (1 - v) * (H - T - B);
    g.font = "12px ui-sans-serif, system-ui, sans-serif";
    g.fillStyle = css("--muted"); g.strokeStyle = css("--line"); g.lineWidth = 1;
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke();
      g.textAlign = "right"; g.fillText(Math.round(v * 100) + "%", L - 6, Y(v) + 4);
    }
    const every = rounds > 8 ? 4 : 1;
    for (let r = 1; r <= rounds; r++) {
      if (r !== 1 && r !== rounds && r % every) continue;
      g.textAlign = r === rounds ? "right" : "center";
      g.fillText("round " + r, X(r), H - 8);
    }
    const now = step / n;
    shown().forEach((i, slot) => {
      const run = runs[i];
      const pts = run.rounds.map((r, k) => [k + 1, r.fit]).filter(([r, v]) => r <= now + 1e-9 && v !== null);
      if (!pts.length) return;
      g.strokeStyle = SERIES[slot]; g.fillStyle = SERIES[slot];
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
    for (const card of $("cards").children) {
      const state = states[Number(card.dataset.run)], run = state.run, n = run.agents.length;
      if (state.at !== Math.min(step, run.steps.length) || force) advance(state, step);
      const cv = card.querySelector("canvas");
      const g = cv.getContext("2d");
      g.imageSmoothingEnabled = false;
      g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(state.buffer, 0, 0, cv.width, cv.height);
      outlines(g, state, cv.width / run.width, 1.5);
      const done = Math.floor(state.at / n);
      const r = done > 0 ? run.rounds[done - 1] : null;
      const q = (k) => card.querySelector(`[data-k="${k}"]`);
      q("painting").innerHTML = r ? bar(r.painting) : `<i class="none" style="flex:1">no full round yet</i>`;
      if (q("believing")) {
        const f = favouring(state);
        q("believing").innerHTML = bar(f.map((c, i) => [[i], c]).concat([[[], n - f.reduce((a, b) => a + b, 0)]]));
      }
      const left = r ? r.seed_left.filter((v) => v !== null && v !== undefined) : [];
      q("left").textContent = !r ? "–" : left.length ? left.join(" / ") : "none seeded";
      q("repainted").textContent = r ? r.repainted : "–";
      q("suns").textContent = r ? r.suns : "–";
      q("failed").textContent = state.failed;
      // One picture: one best-fitting shore, exactly one sun, no seeded cell left that this shore does not have,
      // and it stays so to the last round recorded. Both are the run's own recorded measures.
      const v = q("verdict"), from = run.resolved_from;
      if (!r) { v.textContent = "No full round yet"; v.className = "verdict"; }
      else if (from !== null && done >= from) { v.textContent = `One picture from round ${from}`; v.className = "verdict yes"; }
      else {
        const why = [];
        if (r.against) why.push(`${r.against} seeded cell${r.against === 1 ? "" : "s"} contradict it`);
        if (r.suns !== 1) why.push(`${r.suns} suns`);
        v.textContent = `Not one picture after round ${done}` + (why.length ? `: ${why.join(", ")}` : "");
        v.className = "verdict no";
      }
      card.classList.toggle("waiting", step > run.steps.length);
      q("progress").textContent = `${run.rounds.length} round${run.rounds.length === 1 ? "" : "s"} recorded`;
    }
    const state = states[chosen], run = state.run;
    if (state.at !== Math.min(step, run.steps.length) || force) advance(state, step);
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
    const n = run.agents.length, recorded = Math.ceil(total / n);
    const round = Math.min(recorded, Math.floor((step - 1) / n) + 1);
    $("clock").textContent = step === 0 ? "Before the first turn"
      : step >= total ? `End of what is recorded (round ${recorded})` : `Round ${round} of ${recorded} recorded`;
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
