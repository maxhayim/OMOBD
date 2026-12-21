// OMOBD Smart Gauge Designer. Uses engine/gauge-engine.mjs (the same code
// that generates the firmware's display lists) and the same JSON sources.
// Serve the smart-gauges folder over HTTP (see docs/omobd/SMART_GAUGE_RENDERING.md).
import * as E from "../engine/gauge-engine.mjs";
import { resolveProfile } from "../engine/profiles.mjs";
import { liveAt } from "../simulation/sim.mjs";

const $ = (id) => document.getElementById(id);
const UNIT_SETS = { metric: { temperature: "C", pressure: "bar", speed: "km/h" }, us: { temperature: "F", pressure: "psi", speed: "mph" } };
const THEME_FILES = ["omobd_signature", "mercedes_classic", "jeep_yj_classic", "redline", "modern_digital", "off_road", "night"];
const PROFILE_FILES = ["universal/universal", "mercedes/mercedes_w123", "mercedes/mercedes_w123_300d", "mercedes/mercedes_w123_300d_turbo", "mercedes/mercedes_w123_vent",
  "mercedes/mercedes_w123_combination", "mercedes/mercedes_w123_speedometer", "mercedes/mercedes_w123_tachometer", "jeep-yj/jeep_yj", "jeep-yj/jeep_yj_om617_turbo",
  "jeep-yj/jeep_yj_auxiliary", "jeep-yj/jeep_yj_center_panel", "jeep-yj/jeep_yj_speedometer", "jeep-yj/jeep_yj_tachometer"];
const DASHES = [
  { id: "yj5", name: "Jeep YJ five-gauge centre panel", profile: "jeep_yj_center_panel" },
  { id: "yj7", name: "Jeep YJ seven instruments", profile: "jeep_yj_om617_turbo" },
  { id: "w123", name: "Mercedes W123 three-instrument cluster", profiles: ["mercedes_w123_combination", "mercedes_w123_speedometer", "mercedes_w123_tachometer"] },
  { id: "vent", name: "Mercedes W123 air-vent gauge", profile: "mercedes_w123_vent" },
  { id: "std52", name: "Universal standalone 52 mm gauge", profile: "universal" },
];

const get = async (p) => { const r = await fetch(p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
let uidSeq = 0;
let master, displays, catalog, themes, profiles, scenarios, themesOrig;
const st = { page: 0, digital: false, playing: false, t: 55, bright: 1 };

async function load() {
  [master, displays, catalog, scenarios] = await Promise.all([get("../design/master.json"), get("../hardware/displays.json").then((x) => x.displays), get("../gauges/gauges.json"), get("../simulation/scenarios.json")]);
  themes = await Promise.all(THEME_FILES.map((t) => get(`../themes/${t}.json`)));
  themesOrig = JSON.parse(JSON.stringify(themes));
  profiles = await Promise.all(PROFILE_FILES.map((p) => get(`../profiles/${p}.json`)));
  $("engineInfo").textContent = `engine v${E.ENGINE_VERSION} · master ${master.canvas}×${master.canvas} units`;
}

function opt(sel, items, val) {
  sel.innerHTML = items.map(([v, t]) => `<option value="${v}">${t}</option>`).join("");
  if (val !== undefined) sel.value = val;
}

function fill() {
  opt($("profile"), profiles.map((p) => [p.id, p.name]), "jeep_yj_om617_turbo");
  opt($("theme"), themes.map((t) => [t.id, t.name]));
  opt($("display"), [["all", "All sizes side by side"], ...displays.map((d) => [d.id, `${d.width}×${d.height} ${d.name.replace("Waveshare ", "")}`])], "all");
  opt($("scenario"), scenarios.scenarios.map((s, i) => [i, s.name]), 0);
  opt($("dash"), DASHES.map((d) => [d.id, d.name]), "yj7");
  onProfile();
  syncMasterInputs();
}

function onProfile() {
  const p = resolveProfile(profiles, $("profile").value);
  opt($("slot"), p.slots.map((s) => [s.slot, `OMOBD-${s.slot} · ${s.role}`]));
  $("theme").value = p.defaults.theme;
  $("units").value = p.defaults.units.temperature === "F" ? "us" : "metric";
  onSlot();
}
function onSlot() {
  const p = resolveProfile(profiles, $("profile").value);
  const s = p.slots.find((x) => x.slot === $("slot").value) || p.slots[0];
  opt($("gauge"), catalog.gauges.map((g) => [g.id, `${s.pages.includes(g.id) ? "● " : ""}${g.name}`]), s.pages[0]);
  st.page = 0;
  if ($("display").value !== "all") $("display").value = s.hardware;
  syncTheme(); syncGaugeJson(); draw();
}

const theme = () => themes.find((t) => t.id === $("theme").value);
const gauge = () => E.resolveGauge(catalog, $("gauge").value);

function syncTheme() {
  const t = theme();
  const keys = ["face", "bezelOuter", "tickMajor", "numerals", "label", "readout", "needle", "capRing"];
  $("colors").innerHTML = keys.map((k) => `<label><span>${k}</span><input type="color" data-c="${k}" value="${t.colors[k]}"></label>`).join("");
  $("needleStyle").value = t.needle.style;
  $("numScale").value = t.scale.numerals;
  $("tickScale").value = t.scale.ticks;
}
function syncGaugeJson() { $("gaugeJson").value = JSON.stringify(gauge(), null, 2); }
function syncMasterInputs() {
  $("m_num_r").value = master.layers.numerals.r;
  $("m_num_size").value = master.layers.numerals.size;
  $("m_needle_len").value = master.layers.needle.length;
  $("m_tick_len").value = master.layers.ticksMajor.length;
  $("m_readout").value = master.layers.readout.size;
}

function liveNow() {
  const sc = scenarios.scenarios[+$("scenario").value];
  return liveAt(sc, st.t, Math.round(st.t * 2));
}

function stateFor(lay) {
  const live = liveNow();
  const parts = lay.bindings.map((b) => {
    const s = E.bindingState(b, live, Date.now());
    if ($("manual").checked && b.key !== "local.clock") {
      const g = E.resolveGauge(catalog, b.gauge);
      const sc = g.units[b.unit];
      s.value = sc.min + (+$("value").value) * (sc.max - sc.min); s.health = "ok";
    }
    if ($("severity").value !== "") s.severity = +$("severity").value;
    return s;
  });
  return { parts, stale: $("stale").checked || live === null, connected: live !== null, simulated: true };
}

function render(display, g, t) {
  const units = UNIT_SETS[$("units").value];
  const lay = E.layoutGauge({ master, display, gauge: g, theme: t, catalog, units });
  if (st.digital && lay.readouts.length) { lay.needles = []; for (const r of lay.readouts) { r.size *= 1.8; r.y = lay.cy; } }
  return { lay, svg: E.renderSVG(lay, t, { ...stateFor(lay), uid: `u${++uidSeq}` }) };
}

function draw() {
  const g = gauge(), t = theme();
  const list = $("display").value === "all" ? displays : displays.filter((d) => d.id === $("display").value);
  const probs = [];
  $("previews").innerHTML = list.map((d) => {
    const { lay, svg } = render(d, g, t);
    const p = E.checkLayout(lay, master);
    probs.push(...p.map((x) => `${d.width}px: ${x}`));
    const px = Math.round(d.nominalDiameterMm * 3.2); // on-screen size ∝ advertised physical size
    return `<div class="preview"><div class="screen" style="width:${px}px;height:${px}px;filter:brightness(${st.bright})">${svg.replace(/width="\d+" height="\d+"/, `width="${px}" height="${px}"`)}</div>
      <div class="cap">${d.width}×${d.height} · ${d.advertisedIn}" · ${d.firmware}</div>${lay.reductions.length ? `<div class="warn">${lay.reductions.join("<br>")}</div>` : ""}</div>`;
  }).join("");
  $("problems").innerHTML = probs.length ? probs.join("\n") : `<span class="ok">No clipping, overlap, undersized text or undersized touch targets.</span>`;
  $("tlabel").textContent = `${st.t.toFixed(1)} s ${liveNow() === null ? "(link down)" : ""}`;
  drawDash();
}

function drawDash() {
  const d = DASHES.find((x) => x.id === $("dash").value);
  const slots = (d.profiles || [d.profile]).flatMap((id) => { const p = resolveProfile(profiles, id); return p.slots.map((s) => ({ ...s, theme: p.defaults.theme })); });
  const t = theme();
  $("dashView").innerHTML = `<div class="panel">${slots.map((s) => {
    const hw = displays.find((x) => x.id === s.hardware);
    const g = E.resolveGauge(catalog, s.pages[0]);
    const { svg } = render(hw, g, t);
    const px = Math.round(hw.nominalDiameterMm * 2.4);
    return `<div><div class="screen" style="width:${px}px;height:${px}px;filter:brightness(${st.bright})">${svg.replace(/width="\d+" height="\d+"/, `width="${px}" height="${px}"`)}</div><div class="slotcap">OMOBD-${s.slot} · ${g.name}</div></div>`;
  }).join("")}</div>`;
}

function gesture(kind) {
  const p = resolveProfile(profiles, $("profile").value);
  const s = p.slots.find((x) => x.slot === $("slot").value) || p.slots[0];
  const n = s.pages.length;
  if (kind === "tap" || kind === "left") st.page = (st.page + 1) % n;
  if (kind === "right") st.page = (st.page + n - 1) % n;
  if (kind === "double") st.digital = !st.digital;
  if (kind === "up") st.bright = Math.min(1, st.bright + 0.125);
  if (kind === "down") st.bright = Math.max(0.1, st.bright - 0.125);
  $("bright").value = st.bright;
  if (["tap", "left", "right"].includes(kind)) { $("gauge").value = s.pages[st.page]; syncGaugeJson(); }
  draw();
}

function download(name, obj) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2) + "\n"], { type: "application/json" }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

function wire() {
  $("profile").onchange = onProfile;
  $("slot").onchange = onSlot;
  $("gauge").onchange = () => { syncGaugeJson(); draw(); };
  $("theme").onchange = () => { syncTheme(); draw(); };
  for (const id of ["units", "display", "scenario", "manual", "value", "severity", "stale", "dash"]) $(id).oninput = draw;
  $("scenario").onchange = () => { $("time").max = scenarios.scenarios[+$("scenario").value].duration; draw(); };
  $("time").oninput = () => { st.t = +$("time").value; draw(); };
  $("bright").oninput = () => { st.bright = +$("bright").value; draw(); };
  $("play").onclick = () => { st.playing = !st.playing; $("play").textContent = st.playing ? "❚❚ Pause" : "▶ Play"; };
  document.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => gesture(b.dataset.g)));
  $("colors").oninput = (e) => { if (e.target.dataset.c) { theme().colors[e.target.dataset.c] = e.target.value; draw(); } };
  $("needleStyle").onchange = () => { theme().needle.style = $("needleStyle").value; draw(); };
  $("numScale").oninput = () => { theme().scale.numerals = +$("numScale").value || 1; draw(); };
  $("tickScale").oninput = () => { theme().scale.ticks = +$("tickScale").value || 1; draw(); };
  $("exportTheme").onclick = () => download(`${theme().id}.json`, theme());
  $("resetTheme").onclick = () => { const i = themes.indexOf(theme()); themes[i] = JSON.parse(JSON.stringify(themesOrig[i])); syncTheme(); draw(); };
  const m = [["m_num_r", (v) => (master.layers.numerals.r = v)], ["m_num_size", (v) => (master.layers.numerals.size = v)], ["m_needle_len", (v) => (master.layers.needle.length = v)],
    ["m_tick_len", (v) => { master.layers.ticksMajor.length = v; }], ["m_readout", (v) => (master.layers.readout.size = v)]];
  for (const [id, set] of m) $(id).oninput = () => { const v = +$(id).value; if (v > 0) { set(v); draw(); } };
  $("exportMaster").onclick = () => download("master.json", master);
  $("applyGauge").onclick = () => {
    try {
      const g = JSON.parse($("gaugeJson").value);
      const i = catalog.gauges.findIndex((x) => x.id === g.id);
      if (i < 0) catalog.gauges.push(g); else catalog.gauges[i] = g;
      onSlot(); $("gauge").value = g.id; draw();
    } catch (e) { $("problems").textContent = `Gauge JSON: ${e.message}`; }
  };
  $("exportGauges").onclick = () => download("gauges.json", catalog);
  $("importFile").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const obj = JSON.parse(await f.text());
    if (obj.colors && obj.id) { const i = themes.findIndex((t) => t.id === obj.id); if (i < 0) themes.push(obj); else themes[i] = obj; opt($("theme"), themes.map((t) => [t.id, t.name]), obj.id); syncTheme(); }
    else if (obj.gauges) { catalog = obj; onSlot(); }
    else if (obj.layers && obj.canvas) { master = obj; syncMasterInputs(); }
    draw();
  };
  let lastTs = 0;
  const tick = (ts) => {
    if (st.playing) {
      const dur = scenarios.scenarios[+$("scenario").value].duration;
      st.t = (st.t + (lastTs ? (ts - lastTs) / 1000 : 0)) % dur;
      $("time").value = st.t;
      draw();
    }
    lastTs = ts;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

load().then(() => { fill(); wire(); draw(); }).catch((e) => {
  document.body.innerHTML = `<p style="padding:20px">Could not load the design files (${e.message}). Serve the repository over HTTP, e.g. <code>python3 -m http.server -d . 8000</code> from the repo root, then open <code>http://localhost:8000/smart-gauges/designer/</code>.</p>`;
});
