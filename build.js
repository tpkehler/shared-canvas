/* The builder: composes the description of an experiment and its request code. Every fact about the canvas, the
   agents and the choices on offer comes from builder.js, which the project's export wrote from its settings. The
   checks here are those of the program that composes the run (compose.py), which checks again before running. */
(function () {
  "use strict";
  const B = window.BUILDER;
  const $ = (id) => document.getElementById(id);
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const LAYOUT = ["--l0", "--l1", "--l2", "--l3", "--l4", "--l5"];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const FULL = Math.max(B.width, B.height) - 1;           // a radius that covers the canvas from any cell
  const agent = (name) => B.agents.find((a) => a.name === name);

  let spec = JSON.parse(JSON.stringify(B.own));
  let near = spec.radius > 0 && spec.radius < FULL ? spec.radius : B.own.radius;   // the radius typed for "within"
  let selected = spec.seeded.length ? spec.seeded[0].agent : B.agents[0].name;

  /* ---------- request codes ---------- */
  function encode(s) {
    const bytes = new TextEncoder().encode(JSON.stringify(s));
    let bin = "";
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function decode(code) {
    const bin = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  }

  /* ---------- the rules ---------- */
  const sees = (a, x, y) => Math.max(Math.abs(x - a.at[0]), Math.abs(y - a.at[1])) <= B.view;
  const top = () => (spec.sun ? B.sun.rows[1] + 1 : 0) + spec.strips.length;     // the highest row a shore can be at
  /* The columns that no agent standing in another column sees. Agents above and below are a matter of rows. */
  function ownColumns(a) {
    const xs = [];
    for (let x = 0; x < B.width; x++) {
      if (Math.abs(x - a.at[0]) > B.view) continue;
      if (B.agents.every((o) => o.at[0] === a.at[0] || Math.abs(x - o.at[0]) > B.view)) xs.push(x);
    }
    return [xs[0], xs[xs.length - 1]];
  }
  const rank = (r) => spec.shores.filter(Number.isInteger).slice().sort((a, b) => a - b).indexOf(r);
  const tint = (r) => `var(${LAYOUT[rank(r)] || "--muted"})`;
  function hearers(a, radius) {
    return B.agents.filter((o) => o !== a && Math.max(Math.abs(o.at[0] - a.at[0]), Math.abs(o.at[1] - a.at[1])) <= radius);
  }

  function problems() {
    const out = [];
    const whole = (v) => Number.isInteger(v);
    const t = spec.title.trim();
    if (!t) out.push("Give the experiment a title.");
    else if (t.length > B.longest_title) out.push(`The title is longer than ${B.longest_title} characters.`);
    if (spec.shores.length < 2) out.push("List at least two rows for the shore: with one there is nothing to settle.");
    if (spec.shores.length > B.most_shores) out.push(`List at most ${B.most_shores} rows for the shore.`);
    if (new Set(spec.shores).size !== spec.shores.length) out.push("Two of the shores are at the same row.");
    for (const r of spec.shores) {
      if (!whole(r) || r < top() || r > B.height - 1)
        out.push(`A shore at row ${r} does not fit: with ${spec.strips.length} strip${spec.strips.length === 1 ? "" : "s"} above it` +
          (spec.sun ? " and the sun's rows kept clear" : "") + `, a shore can be at rows ${top()} to ${B.height - 1}.`);
    }
    spec.seeded.forEach((s, i) => {
      const a = agent(s.agent), label = `Stretch ${i + 1} (${s.agent}, shore at row ${s.shore})`;
      if (!spec.shores.includes(s.shore)) { out.push(`${label}: row ${s.shore} is no longer one of the shores.`); return; }
      if (!(whole(s.x[0]) && whole(s.x[1]) && 0 <= s.x[0] && s.x[0] <= s.x[1] && s.x[1] <= B.width - 1)) {
        out.push(`${label}: the columns must run from a lower to a higher number within 0 to ${B.width - 1}.`); return;
      }
      const rows = [];
      for (let y = s.shore - spec.strips.length; y <= s.shore; y++) rows.push(y);
      const unseen = rows.filter((y) => Math.abs(y - a.at[1]) > B.view);
      if (unseen.length) out.push(`${label}: ${s.agent} sees rows ${a.at[1] - B.view} to ${Math.min(B.height - 1, a.at[1] + B.view)} and cannot see row ${unseen.join(", ")}.`);
      else if (s.x[0] < a.at[0] - B.view || s.x[1] > a.at[0] + B.view) out.push(`${label}: ${s.agent} sees columns ${Math.max(0, a.at[0] - B.view)} to ${Math.min(B.width - 1, a.at[0] + B.view)} only.`);
      for (const o of B.agents) {
        if (o === a) continue;
        const shared = rows.some((y) => { for (let x = s.x[0]; x <= s.x[1]; x++) if (sees(o, x, y)) return true; return false; });
        if (shared) { out.push(`${label}: part of it is also in ${o.name}'s view, so it would not be one agent's evidence alone.`); break; }
      }
    });
    if (!whole(spec.radius) || spec.radius < 0 || spec.radius > FULL) out.push(`The message distance must be a whole number from 1 to ${FULL - 1}.`);
    if (!spec.arms.length) out.push("Choose at least one group.");
    if (!whole(spec.rounds) || spec.rounds < 1) out.push("The rounds must be a whole number, 1 or more.");
    return out;
  }

  /* ---------- the form ---------- */
  function number(value, change, cls) {
    const i = document.createElement("input");
    i.type = "number"; i.value = value; i.className = cls || "narrow";
    i.addEventListener("input", () => { change(i.value === "" ? NaN : Number(i.value)); render(false); });
    return i;
  }
  function button(text, click, label) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = text; b.className = "small";
    if (label) b.setAttribute("aria-label", label);
    b.addEventListener("click", () => { click(); render(true); });
    return b;
  }

  function form() {
    $("title").value = spec.title;
    if (spec.shores.every(Number.isInteger)) spec.shores.sort((a, b) => a - b);
    const shores = $("shores");
    shores.innerHTML = "";
    spec.shores.forEach((r, i) => {
      const chip = document.createElement("span");
      chip.className = "chip";
      chip.innerHTML = `<i style="background:${tint(r)}"></i>row `;
      chip.appendChild(number(r, (v) => {
        const old = spec.shores[i];
        spec.shores[i] = v;
        spec.seeded.forEach((s) => { if (s.shore === old) s.shore = v; });
      }));
      if (spec.shores.length > 2) chip.appendChild(button("×", () => {
        spec.seeded = spec.seeded.filter((s) => s.shore !== spec.shores[i]);
        spec.shores.splice(i, 1);
      }, `Remove the shore at row ${r}`));
      shores.appendChild(chip);
    });
    $("add-shore").disabled = spec.shores.length >= B.most_shores;

    const strips = $("strips");
    strips.innerHTML = "";
    Object.entries(B.strips).forEach(([name, colour]) => {
      const l = document.createElement("label");
      l.className = "check";
      l.innerHTML = `<input type="checkbox" ${spec.strips.includes(name) ? "checked" : ""}> <i class="swatch" style="background:${B.palette[colour]}"></i>${name}`;
      l.firstChild.addEventListener("change", (e) => {
        const on = new Set(spec.strips);
        e.target.checked ? on.add(name) : on.delete(name);
        spec.strips = Object.keys(B.strips).filter((n) => on.has(n));
        render(true);
      });
      strips.appendChild(l);
    });
    $("sun").checked = spec.sun;

    const seeded = $("seeded");
    seeded.innerHTML = "";
    spec.seeded.forEach((s, i) => {
      const row = document.createElement("div");
      row.className = "stretch";
      const who = document.createElement("select");
      who.setAttribute("aria-label", "Agent that sees it");
      who.innerHTML = B.agents.map((a) => `<option ${a.name === s.agent ? "selected" : ""}>${a.name}</option>`).join("");
      who.addEventListener("change", () => { s.agent = who.value; s.x = ownColumns(agent(s.agent)); selected = s.agent; render(true); });
      const shore = document.createElement("select");
      shore.setAttribute("aria-label", "Shore it shows");
      shore.innerHTML = spec.shores.map((r) => `<option value="${r}" ${r === s.shore ? "selected" : ""}>shore at row ${r}</option>`).join("");
      shore.addEventListener("change", () => { s.shore = Number(shore.value); render(true); });
      row.append("Agent ", who, " sees the ", shore, ", columns ", number(s.x[0], (v) => (s.x[0] = v)), " to ", number(s.x[1], (v) => (s.x[1] = v)), " ",
        button("×", () => spec.seeded.splice(i, 1), `Remove stretch ${i + 1}`));
      seeded.appendChild(row);
    });
    if (!spec.seeded.length) seeded.innerHTML = `<p class="note small">No stretch: the canvas starts blank.</p>`;

    const mode = spec.radius === 0 ? "nobody" : spec.radius >= FULL ? "everyone" : "near";
    document.querySelectorAll('input[name="reach"]').forEach((r) => (r.checked = r.value === mode));
    $("radius").value = Number.isNaN(near) ? "" : near;
    $("radius").max = FULL - 1;

    const groups = $("groups");
    groups.innerHTML = "";
    B.groups.forEach((g) => {
      const l = document.createElement("label");
      l.className = "check";
      l.innerHTML = `<input type="checkbox" ${spec.arms.includes(g.id) ? "checked" : ""}> ${esc(g.title)}`;
      l.firstChild.addEventListener("change", (e) => {
        const on = new Set(spec.arms);
        e.target.checked ? on.add(g.id) : on.delete(g.id);
        spec.arms = B.groups.map((x) => x.id).filter((id) => on.has(id));
        render(false);
      });
      groups.appendChild(l);
    });
    $("rounds").value = Number.isNaN(spec.rounds) ? "" : spec.rounds;
  }

  /* ---------- the preview ---------- */
  function cellsOf(s) {
    const cells = [];
    spec.strips.forEach((name, i) => { for (let x = s.x[0]; x <= s.x[1]; x++) cells.push([x, s.shore - spec.strips.length + i, B.strips[name]]); });
    for (let x = s.x[0]; x <= s.x[1]; x++) cells.push([x, s.shore, B.water]);
    return cells;
  }

  function preview() {
    const cv = $("preview"), g = cv.getContext("2d"), u = cv.width / B.width;
    g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
    if (spec.sun) {
      g.fillStyle = "rgba(229,217,0,.12)";
      g.fillRect(0, B.sun.rows[0] * u, cv.width, (B.sun.rows[1] - B.sun.rows[0] + 1) * u);
      g.fillStyle = "rgba(60,60,60,.7)"; g.font = "12px ui-sans-serif, system-ui, sans-serif"; g.textAlign = "left";
      g.fillText(`the sun goes somewhere in rows ${B.sun.rows[0]} to ${B.sun.rows[1]}`, 8, 16);
    }
    spec.shores.forEach((r) => {
      if (!Number.isInteger(r)) return;
      const col = css(LAYOUT[rank(r)] || "--muted");
      g.strokeStyle = col; g.lineWidth = 1.5; g.setLineDash([3, 5]);
      g.beginPath(); g.moveTo(0, r * u); g.lineTo(cv.width, r * u); g.stroke(); g.setLineDash([]);
      g.fillStyle = col; g.fillRect(0, r * u - 2, 14, 4);
      g.font = "600 12px ui-sans-serif, system-ui, sans-serif"; g.textAlign = "right";
      g.fillText(`row ${r}`, cv.width - 6, r * u - 4);
    });
    spec.seeded.forEach((s) => {
      const i = rank(s.shore);
      if (i < 0 || !s.x.every(Number.isInteger) || s.x[0] > s.x[1]) return;
      for (const [x, y, c] of cellsOf(s)) { g.fillStyle = B.palette[c]; g.fillRect(x * u, y * u, u, u); }
      g.strokeStyle = css(LAYOUT[i]); g.lineWidth = 2;
      g.strokeRect(s.x[0] * u - 1, (s.shore - spec.strips.length) * u - 1, (s.x[1] - s.x[0] + 1) * u + 2, (spec.strips.length + 1) * u + 2);
    });
    const a = agent(selected), heard = Number.isInteger(spec.radius) ? hearers(a, spec.radius) : [];
    const box = (r, dash, colour, width) => {
      const x0 = Math.max(0, a.at[0] - r), y0 = Math.max(0, a.at[1] - r);
      const x1 = Math.min(B.width - 1, a.at[0] + r), y1 = Math.min(B.height - 1, a.at[1] + r);
      g.setLineDash(dash); g.strokeStyle = colour; g.lineWidth = width;
      g.strokeRect(x0 * u + 1, y0 * u + 1, (x1 - x0 + 1) * u - 2, (y1 - y0 + 1) * u - 2); g.setLineDash([]);
    };
    if (spec.radius > 0 && Number.isInteger(spec.radius)) box(spec.radius, [2, 4], "rgba(11,111,164,.9)", 2);
    box(B.view, [6, 4], "rgba(20,24,30,.8)", 2);
    for (const o of B.agents) {
      const on = o === a, hears = heard.includes(o);
      g.beginPath(); g.arc((o.at[0] + 0.5) * u, (o.at[1] + 0.5) * u, on ? 6 : 4.5, 0, Math.PI * 2);
      g.fillStyle = on ? "#0b6fa4" : hears ? "#bfe3f5" : "#fff"; g.fill();
      g.lineWidth = 1.5; g.strokeStyle = "rgba(20,24,30,.6)"; g.stroke();
      g.fillStyle = "rgba(20,24,30,.85)"; g.font = "11px ui-sans-serif, system-ui, sans-serif"; g.textAlign = "left";
      g.fillText(o.name, (o.at[0] + 0.5) * u + 8, (o.at[1] + 0.5) * u + 4);
    }
    const sawn = spec.seeded.filter((s) => s.agent === selected).map((s) => `the shore at row ${s.shore}`);
    $("who").textContent = `${selected} (click another agent to choose it): the dashed square is what it sees and can paint. ` +
      (sawn.length ? `It starts with ${sawn.join(" and ")} in view. ` : "It starts with nothing painted in view. ") +
      (spec.radius === 0 ? "Its messages reach nobody." : `Its messages reach ${heard.length} of the ${B.agents.length - 1} other agents` +
        (spec.radius >= FULL ? "." : " (inside the dotted square, shaded)."));
  }

  function pictures() {
    const box = $("pictures");
    box.innerHTML = "";
    spec.shores.slice().sort((a, b) => a - b).forEach((r) => {
      const f = document.createElement("figure");
      const cv = document.createElement("canvas");
      cv.width = B.width; cv.height = B.height;
      const g = cv.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, B.width, B.height);
      if (Number.isInteger(r) && r >= top() && r <= B.height - 1) {
        spec.strips.forEach((name, k) => { g.fillStyle = B.palette[B.strips[name]]; g.fillRect(0, r - spec.strips.length + k, B.width, 1); });
        g.fillStyle = B.palette[B.water]; g.fillRect(0, r, B.width, B.height - r);
        if (spec.sun) { g.fillStyle = B.palette[B.sun.colour]; g.beginPath(); g.arc(12, (B.sun.rows[0] + B.sun.rows[1]) / 2 + 0.5, 2.2, 0, Math.PI * 2); g.fill(); }
      }
      f.appendChild(cv);
      const c = document.createElement("figcaption");
      c.innerHTML = `<i style="background:${tint(r)}"></i>shore at row ${r}`;
      f.appendChild(c);
      box.appendChild(f);
    });
  }

  function summary(bad) {
    const calls = spec.arms.reduce((n, id) => n + B.groups.find((g) => g.id === id).calls, 0) * B.agents.length * (spec.rounds || 0);
    const sides = {};
    spec.seeded.forEach((s) => (sides[s.shore] = (sides[s.shore] || 0) + 1));
    const start = spec.seeded.length
      ? Object.entries(sides).map(([r, n]) => `${n} agent${n === 1 ? "" : "s"} see${n === 1 ? "s" : ""} the shore at row ${r}`).join(", ")
      : "a blank canvas";
    const reach = spec.radius === 0 ? "nobody" : spec.radius >= FULL ? "every other agent" : `agents within ${spec.radius} cells`;
    $("summary").innerHTML =
      `<p><b>Picture:</b> ${spec.shores.length} possible pictures, ${spec.strips.length ? spec.strips.join(", ") + " above the water" : "water only"}` +
      `${spec.sun ? ", one sun" : ", no sun"}.</p>` +
      `<p><b>Start:</b> ${esc(start)}.</p><p><b>Messages reach:</b> ${reach}.</p>` +
      `<p><b>Groups:</b> ${spec.arms.length ? spec.arms.map((id) => esc(B.groups.find((g) => g.id === id).title)).join("; ") : "none"}.</p>` +
      `<p><b>Cost of the run:</b> ${spec.rounds || 0} rounds, about ${calls.toLocaleString("en")} language-model calls ` +
      `(a Bayesian agent makes ${B.groups.find((g) => g.kind === "bayesian").calls} a turn, a prompted agent ${B.groups.find((g) => g.kind === "prompt").calls}).</p>`;
    $("problems").innerHTML = bad.length ? `<p>This experiment cannot run yet:</p><ul>${bad.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "";
    $("request").hidden = bad.length > 0;
    if (!bad.length) {
      const out = { ...spec, title: spec.title.trim(), shores: spec.shores.slice().sort((a, b) => a - b) };
      const code = encode(out);
      $("code").value = code;
      $("link").href = "#" + code;
    }
  }

  /* Redraws everything; the form itself only when its rows changed, so that typing is not interrupted. */
  function render(rebuild) {
    if (rebuild) form();
    preview();
    pictures();
    summary(problems());
  }

  /* ---------- wiring ---------- */
  $("title").addEventListener("input", (e) => { spec.title = e.target.value; render(false); });
  $("sun").addEventListener("change", (e) => { spec.sun = e.target.checked; render(false); });
  $("add-shore").addEventListener("click", () => {
    // the row half-way down the largest gap left between the shores and the limits a shore can be at
    const marks = [top() - 1, ...spec.shores.filter(Number.isInteger).slice().sort((a, b) => a - b), B.height];
    let best = 0;
    for (let i = 1; i < marks.length; i++) if (marks[i] - marks[i - 1] > marks[best + 1] - marks[best]) best = i - 1;
    spec.shores.push(Math.floor((marks[best] + marks[best + 1]) / 2));
    render(true);
  });
  $("add-stretch").addEventListener("click", () => {
    const a = agent(selected);
    // the shore this agent can see whole, if there is one; else the first, and the page says why it does not fit
    const fits = spec.shores.find((r) => r - spec.strips.length > a.at[1] - B.view && r < a.at[1] + B.view);
    spec.seeded.push({ shore: fits === undefined ? spec.shores[0] : fits, x: ownColumns(a), agent: a.name });
    render(true);
  });
  document.querySelectorAll('input[name="reach"]').forEach((r) => r.addEventListener("change", () => {
    spec.radius = r.value === "nobody" ? 0 : r.value === "everyone" ? FULL : near;
    render(false);
  }));
  $("radius").addEventListener("input", (e) => {
    near = e.target.value === "" ? NaN : Number(e.target.value);
    document.querySelector('input[name="reach"][value="near"]').checked = true;
    spec.radius = Number.isInteger(near) && near >= 1 && near < FULL ? near : NaN;
    render(false);
  });
  $("rounds").addEventListener("input", (e) => { spec.rounds = e.target.value === "" ? NaN : Number(e.target.value); render(false); });
  $("preview").addEventListener("click", (e) => {
    const cv = $("preview"), box = cv.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * B.width, y = ((e.clientY - box.top) / box.height) * B.height;
    selected = B.agents.slice().sort((p, q) => Math.hypot(p.at[0] - x, p.at[1] - y) - Math.hypot(q.at[0] - x, q.at[1] - y))[0].name;
    render(false);
  });
  $("copy").addEventListener("click", async () => {
    $("code").select();
    try { await navigator.clipboard.writeText($("code").value); $("copy").textContent = "Copied"; }
    catch (err) { document.execCommand("copy"); $("copy").textContent = "Copied"; }
    setTimeout(() => ($("copy").textContent = "Copy the code"), 1500);
  });
  function fromHash() {
    if (location.hash.length < 2) return;
    try {
      const s = decode(location.hash.slice(1));
      if (s && s.v === 1 && Array.isArray(s.shores) && Array.isArray(s.seeded) && Array.isArray(s.arms) && Array.isArray(s.strips)) {
        spec = s;
        near = spec.radius > 0 && spec.radius < FULL ? spec.radius : B.own.radius;
        selected = spec.seeded.length ? spec.seeded[0].agent : B.agents[0].name;
      }
    } catch (err) { /* not a code: keep the starting choices */ }
  }
  addEventListener("hashchange", () => { fromHash(); render(true); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => render(false));

  fromHash();
  render(true);
})();
