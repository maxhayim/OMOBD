#!/usr/bin/env node
// Validate the smart-gauge sources and regenerate everything derived from them:
//   artwork/generated/previews/**.svg   visual regression previews
//   firmware/src/generated/gauge_assets.h   display lists for the firmware
// All output comes from engine/gauge-engine.mjs; nothing is hand-drawn.
//
//   node tools/build-assets.mjs           validate + write
//   node tools/build-assets.mjs --check   validate + fail if outputs are stale (CI)

import { writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import * as E from "../engine/gauge-engine.mjs";
import { resolveProfile } from "../engine/profiles.mjs";
import { loadAll, ROOT } from "../engine/load-node.mjs";
import { liveAt } from "../simulation/sim.mjs";

const CHECK = process.argv.includes("--check");
const FIRMWARE_TARGET = "esp32s3_amoled_175";
const UNIT_SETS = {
  metric: { temperature: "C", pressure: "bar", speed: "km/h" },
  us: { temperature: "F", pressure: "psi", speed: "mph" },
};
const PREVIEW_THEME_GAUGES = ["rpm", "boost", "combination", "clock", "boost_digital"];
const PREVIEW_TIME = Date.UTC(2026, 0, 1, 10, 10, 30); // hands at 10:10, like a catalogue photo
const PREVIEW_SIM_T = 55; // seconds into warmup_drive

// ------------------------------------------------------------ validation ----
export function validate(src) {
  const { master, displays, catalog, themes, profiles, scenarios } = src;
  const errs = [];
  const gaugeIds = new Set(catalog.gauges.map((g) => g.id));
  const themeIds = new Set(themes.map((t) => t.id));
  const displayIds = new Set(displays.map((d) => d.id));
  for (const g of catalog.gauges) {
    if (g.type === "combo") {
      for (const p of g.parts) {
        if (!gaugeIds.has(p.gauge)) errs.push(`${g.id}: part gauge '${p.gauge}' unknown`);
        if (!master.combo.regions[p.region]) errs.push(`${g.id}: region '${p.region}' unknown`);
      }
      continue;
    }
    if (!g.source || !g.source.key) errs.push(`${g.id}: no telemetry source`);
    for (const z of g.zones || []) if (!z.source) errs.push(`${g.id}: zone ${z.from}-${z.to} has no cited source (thresholds must be validated)`);
    for (const [u, sc] of Object.entries(g.units || {})) {
      if (g.type === "clock") continue;
      if (!E.UNIT_CONVERSIONS[g.source.quantity] || !E.UNIT_CONVERSIONS[g.source.quantity][u]) errs.push(`${g.id}: unit '${u}' has no conversion for ${g.source.quantity}`);
      if (!(sc.max > sc.min)) errs.push(`${g.id}/${u}: max must exceed min`);
      if (g.type === "dial" && !(sc.major > 0)) errs.push(`${g.id}/${u}: major interval missing`);
    }
  }
  for (const t of themes) {
    const c = t.colors;
    for (const k of ["background", "face", "tickMajor", "numerals", "label", "units", "readout", "needle", "severityWarning", "severityAlarm", "stale", "statusOk", "statusLost", "simulated"]) if (!/^#[0-9a-f]{6}$/i.test(c[k] || "")) errs.push(`${t.id}: colour '${k}' missing or not #rrggbb`);
    // legibility: text 4.5:1, major ticks and needle 3:1 against the dial face
    for (const k of ["numerals", "label", "readout", "units"]) if (c[k] && E.contrastRatio(c[k], c.face) < 4.5) errs.push(`${t.id}: ${k} contrast ${E.contrastRatio(c[k], c.face).toFixed(2)} < 4.5`);
    for (const k of ["tickMajor", "needle", "severityWarning", "severityAlarm"]) if (c[k] && E.contrastRatio(c[k], c.face) < 3) errs.push(`${t.id}: ${k} contrast ${E.contrastRatio(c[k], c.face).toFixed(2)} < 3`);
  }
  for (const p of profiles) {
    let r;
    try { r = resolveProfile(profiles, p.id); } catch (e) { errs.push(`${p._file}: ${e.message}`); continue; }
    if (!themeIds.has(r.defaults.theme)) errs.push(`${p.id}: theme '${r.defaults.theme}' unknown`);
    const ids = new Set();
    for (const s of r.slots) {
      if (ids.has(s.slot)) errs.push(`${p.id}: duplicate slot ${s.slot}`);
      ids.add(s.slot);
      if (!/^G\d{2}$/.test(s.slot)) errs.push(`${p.id}: slot '${s.slot}' must look like G01`);
      if (!displayIds.has(s.hardware)) errs.push(`${p.id}/${s.slot}: hardware '${s.hardware}' unknown`);
      for (const g of s.pages) if (!gaugeIds.has(g)) errs.push(`${p.id}/${s.slot}: gauge '${g}' unknown`);
    }
    for (const [q, u] of Object.entries(r.defaults.units || {})) if (!E.UNIT_CONVERSIONS[q] || !E.UNIT_CONVERSIONS[q][u]) errs.push(`${p.id}: unit ${q}=${u} unknown`);
  }
  for (const s of scenarios.scenarios) for (const [k, tr] of Object.entries(s.tracks)) {
    for (let i = 1; i < tr.length; i++) if (!(tr[i][0] > tr[i - 1][0])) errs.push(`scenario ${s.id}/${k}: times must increase`);
  }
  // every gauge x theme x display x unit system must lay out cleanly
  for (const d of displays) for (const g of catalog.gauges) for (const t of themes) for (const [us, units] of Object.entries(UNIT_SETS)) {
    const lay = E.layoutGauge({ master, display: d, gauge: g, theme: t, catalog, units });
    for (const p of E.checkLayout(lay, master)) errs.push(`${d.id}/${g.id}/${t.id}/${us}: ${p}`);
  }
  return errs;
}

// ------------------------------------------------------------ previews ----
function previewState(lay, scenario) {
  const live = liveAt(scenario, PREVIEW_SIM_T, 1);
  return { parts: lay.bindings.map((b) => E.bindingState(b, live, PREVIEW_TIME, true)), connected: true, simulated: true };
}

function previews(src) {
  const { master, displays, catalog, themes, scenarios } = src;
  const sc = scenarios.scenarios[0];
  const files = {};
  const sig = themes.find((t) => t.id === "omobd_signature");
  for (const d of displays) for (const g of catalog.gauges) {
    const lay = E.layoutGauge({ master, display: d, gauge: g, theme: sig, catalog, units: UNIT_SETS.metric });
    files[`artwork/generated/previews/by-display/${d.id}/${g.id}.svg`] = E.renderSVG(lay, sig, previewState(lay, sc)) + "\n";
  }
  const amoled = displays.find((d) => d.id === FIRMWARE_TARGET);
  for (const t of themes) for (const gid of PREVIEW_THEME_GAUGES) {
    const g = E.resolveGauge(catalog, gid);
    const lay = E.layoutGauge({ master, display: amoled, gauge: g, theme: t, catalog, units: UNIT_SETS.metric });
    files[`artwork/generated/previews/by-theme/${t.id}/${gid}.svg`] = E.renderSVG(lay, t, previewState(lay, sc)) + "\n";
  }
  return files;
}

// ------------------------------------------------------------ firmware ----
const rgb565 = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return "0x" + ((((n >> 19) & 0x1f) << 11) | (((n >> 10) & 0x3f) << 5) | ((n >> 3) & 0x1f)).toString(16).padStart(4, "0").toUpperCase();
};
const q4 = (v) => Math.round(v * 4); // 1/4 px fixed point
const d10 = (v) => Math.round(v * 10); // 1/10 degree
const cstr = (s) => JSON.stringify(String(s)).replace(/[\u0080-\uffff]/g, (ch) => ({ "°": "\\370", "—": "-" }[ch] || "?"));
const f = (v) => (Number.isFinite(v) ? (Number.isInteger(v) ? `${v}.0f` : `${v}f`) : "NAN");
const HEALTH = { ok: 0, no_reading: 1, fault: 2, out_of_range: 3, disabled: 4, not_fitted: 5, no_data: 6, unverified: 7 };
const ANCHOR = { start: 0, middle: 1, end: 2 };
const PRIM = { circle: 0, ring: 1, arc: 2, line: 3, text: 4 };
const STYLE = { taper: 0, bar: 1, line: 2 };

function primC(p) {
  const c = rgb565(p.fill);
  switch (p.t) {
    case "circle": return `{${PRIM.circle},0,${c},${q4(p.cx)},${q4(p.cy)},${q4(p.r)},0,0,0,nullptr}`;
    case "ring": return `{${PRIM.ring},0,${c},${q4(p.cx)},${q4(p.cy)},${q4(p.r0)},${q4(p.r1)},0,0,nullptr}`;
    case "arc": return `{${PRIM.arc},0,${c},${q4(p.cx)},${q4(p.cy)},${q4(p.r0)},${q4(p.r1)},${d10(p.a0)},${d10(p.a1)},nullptr}`;
    case "line": return `{${PRIM.line},0,${c},${q4(p.x0)},${q4(p.y0)},${q4(p.x1)},${q4(p.y1)},${q4(p.w)},0,nullptr}`;
    case "text": return `{${PRIM.text},${ANCHOR[p.anchor]},${c},${q4(p.x)},${q4(p.y)},${q4(p.size)},0,0,0,${cstr(p.text)}}`;
  }
  throw new Error(p.t);
}
const mapC = (m) => `{${f(m.min)},${f(m.max)},${f(m.start)},${f(m.sweep)}}`;

function firmwareHeader(src) {
  const { master, displays, catalog, themes, profiles, scenarios } = src;
  const d = displays.find((x) => x.id === FIRMWARE_TARGET);
  const L = [];
  L.push(`// GENERATED by smart-gauges/tools/build-assets.mjs from the master design. Do not edit.`);
  L.push(`// Target: ${d.name} (${d.width}x${d.height}). Engine v${E.ENGINE_VERSION}.`);
  L.push(`#pragma once`, `#include "sg_types.h"`, `namespace sg { namespace assets {`);
  L.push(`static constexpr int16_t WIDTH = ${d.width}, HEIGHT = ${d.height};`);
  L.push(`static constexpr uint8_t N_THEMES = ${themes.length}, N_GAUGES = ${catalog.gauges.length}, N_UNITSETS = ${Object.keys(UNIT_SETS).length};`);
  L.push(`static const char* const THEME_NAMES[N_THEMES] = {${themes.map((t) => cstr(t.name)).join(",")}};`);
  L.push(`static const char* const THEME_IDS[N_THEMES] = {${themes.map((t) => cstr(t.id)).join(",")}};`);
  L.push(`static const char* const GAUGE_IDS[N_GAUGES] = {${catalog.gauges.map((g) => cstr(g.id)).join(",")}};`);
  L.push(`static const char* const UNITSET_IDS[N_UNITSETS] = {${Object.keys(UNIT_SETS).map(cstr).join(",")}};`);
  const faces = [];
  let n = 0;
  for (const [usId, units] of Object.entries(UNIT_SETS)) for (const g of catalog.gauges) for (const t of themes) {
    const lay = E.layoutGauge({ master, display: d, gauge: g, theme: t, catalog, units });
    const id = `f${n++}`;
    L.push(`// ${usId} / ${g.id} / ${t.id}`);
    L.push(`static const Prim ${id}_p[] = {${lay.prims.map(primC).join(",")}};`);
    L.push(`static const Needle ${id}_n[] = {${lay.needles.map((x) => `{${x.bind},${x.field === "hour" ? 1 : x.field === "minute" ? 2 : 0},${STYLE[x.style]},${q4(x.cx)},${q4(x.cy)},${q4(x.length)},${q4(x.tail)},${q4(x.wBase)},${q4(x.wTip)},${rgb565(x.fill)},${x.shadow ? 1 : 0},${x.shadow ? q4(x.shadow.dx) : 0},${x.shadow ? q4(x.shadow.dy) : 0},${x.shadow ? rgb565(x.shadow.fill) : 0},${x.cap ? 1 : 0},${x.cap ? q4(x.cap.r) : 0},${x.cap ? q4(x.cap.ring) : 0},${x.cap ? rgb565(x.cap.fill) : 0},${x.cap ? rgb565(x.cap.ringFill) : 0},${mapC(x.map)}}`).join(",") || "{}"}};`);
    L.push(`static const Readout ${id}_r[] = {${lay.readouts.map((x) => `{${x.bind},${q4(x.x)},${q4(x.y)},${q4(x.size)},${rgb565(x.fill)},${x.precision},${f(x.step)},${cstr(x.sample)}}`).join(",") || "{}"}};`);
    L.push(`static const Ring ${id}_g[] = {${lay.rings.map((x) => `{${x.bind},${q4(x.cx)},${q4(x.cy)},${q4(x.r0)},${q4(x.r1)},${mapC(x.map)},${rgb565(x.fill)},${rgb565(x.track)}}`).join(",") || "{}"}};`);
    L.push(`static const Binding ${id}_b[] = {${lay.bindings.map((b) => {
      const conv = b.key === "local.clock" ? [1, 0] : E.UNIT_CONVERSIONS[b.quantity][b.unit];
      return `{${cstr(b.key)},${cstr(b.field || "")},${cstr(E.unitLabel(b.unit))},${f(conv[0])},${f(conv[1])},${b.verified ? 1 : 0},${b.key === "local.clock" ? 1 : 0}}`;
    }).join(",")}};`);
    const c = t.colors;
    faces.push(`{${cstr(g.id)},${cstr(t.id)},${id}_p,${lay.prims.length},${id}_n,${lay.needles.length},${id}_r,${lay.readouts.length},${id}_g,${lay.rings.length},${id}_b,${lay.bindings.length},` +
      `{${["severityWarning", "severityAlarm", "stale", "statusOk", "statusLost", "simulated"].map((k) => rgb565(c[k])).join(",")}},` +
      `${lay.status ? `${q4(lay.status.x)},${q4(lay.status.y)},${q4(lay.status.r)}` : "0,0,0"},${lay.warning ? `${q4(lay.warning.x)},${q4(lay.warning.y)},${q4(lay.warning.size)}` : "0,0,0"}}`);
  }
  L.push(`// FACES[(unitset * N_GAUGES + gauge) * N_THEMES + theme]`);
  L.push(`static const Face FACES[] = {${faces.join(",\n")}};`);
  // profiles -> slots
  const slots = [];
  for (const p of profiles) {
    const r = resolveProfile(profiles, p.id);
    const us = r.defaults.units.temperature === "F" ? 1 : 0;
    for (const s of r.slots) {
      const idx = s.pages.map((g) => catalog.gauges.findIndex((x) => x.id === g));
      const sid = `s_${p.id}_${s.slot}`;
      L.push(`static const uint8_t ${sid}[] = {${idx.join(",")}};`);
      slots.push(`{${cstr(p.id)},${cstr(s.slot)},${themes.findIndex((t) => t.id === r.defaults.theme)},${us},${sid},${idx.length},${r.defaults.pollMs},${r.defaults.staleMs}}`);
    }
  }
  L.push(`static const Slot SLOTS[] = {${slots.join(",\n")}};`);
  L.push(`static constexpr uint16_t N_SLOTS = ${slots.length};`);
  // scenarios
  const scen = [];
  scenarios.scenarios.forEach((s, si) => {
    const tracks = Object.entries(s.tracks).map(([k, tr], ti) => {
      const nm = `sc${si}_t${ti}`;
      L.push(`static const float ${nm}_t[] = {${tr.map((x) => f(x[0])).join(",")}};`);
      L.push(`static const float ${nm}_v[] = {${tr.map((x) => (x[1] === null ? "NAN" : f(x[1]))).join(",")}};`);
      return `{${cstr(k)},${nm}_t,${nm}_v,${tr.length}}`;
    });
    L.push(`static const Track sc${si}_tracks[] = {${tracks.join(",")}};`);
    const win = [...(s.faults || []).map((w) => `{${cstr(w.key)},${f(w.from)},${f(w.to)},${HEALTH[w.health]},0}`), ...(s.severity || []).map((w) => `{${cstr(w.key)},${f(w.from)},${f(w.to)},0,${w.severity}}`)];
    L.push(`static const Window sc${si}_win[] = {${win.join(",") || "{}"}};`);
    L.push(`static const float sc${si}_off[] = {${(s.offline || []).flat().map(f).join(",") || "0"}};`);
    scen.push(`{${cstr(s.name)},${f(s.duration)},sc${si}_tracks,${tracks.length},sc${si}_win,${win.length},sc${si}_off,${(s.offline || []).length}}`);
  });
  L.push(`static const Scenario SCENARIOS[] = {${scen.join(",")}};`);
  L.push(`static constexpr uint8_t N_SCENARIOS = ${scen.length};`);
  L.push(`}}  // namespace sg::assets`, ``);
  return { "firmware/src/generated/gauge_assets.h": L.join("\n") };
}


// ------------------------------------------------------------ parity vectors ----
// Expected results computed by the JS engine; the firmware host tests must
// reproduce them (needle geometry, value mapping, unit conversion, simulation).
function parityVectors(src) {
  const { master, displays, catalog, themes, scenarios } = src;
  const d = displays.find((x) => x.id === FIRMWARE_TARGET);
  const L = ["// GENERATED by smart-gauges/tools/build-assets.mjs. Do not edit.", "#pragma once", "namespace vec {"];
  const sig = themes.find((t) => t.id === "omobd_signature");
  const jeep = themes.find((t) => t.id === "jeep_yj_classic");
  const modern = themes.find((t) => t.id === "modern_digital");
  // face indices as laid out in FACES
  const faceIndex = (us, g, t) => (Object.keys(UNIT_SETS).indexOf(us) * catalog.gauges.length + catalog.gauges.findIndex((x) => x.id === g)) * themes.length + themes.findIndex((x) => x.id === t);
  const needles = [];
  for (const [us, g, th] of [["metric", "rpm", sig], ["us", "boost", jeep], ["metric", "oil_pressure", modern]]) {
    const lay = E.layoutGauge({ master, display: d, gauge: E.resolveGauge(catalog, g), theme: th, catalog, units: UNIT_SETS[us] });
    const n = lay.needles[0];
    // use the fixed-point values the firmware sees
    const nq = { ...n, cx: q4(n.cx) / 4, cy: q4(n.cy) / 4, length: q4(n.length) / 4, tail: q4(n.tail) / 4, wBase: q4(n.wBase) / 4, wTip: q4(n.wTip) / 4 };
    for (const v of [n.map.min, (n.map.min + n.map.max) / 2, n.map.max * 0.8, n.map.max * 5]) {
      const a = E.valueToAngle(n.map, v);
      const poly = E.needlePolygon(nq, a);
      needles.push(`{${faceIndex(us, g, th.id)},${f(v)},${f(a)},${poly.length},{${poly.map((q) => `{${f(q[0])},${f(q[1])}}`).join(",")}}}`);
    }
  }
  L.push("struct NeedleVec { int face; float value; float angle; int n; struct { float x, y; } pts[6]; };");
  L.push(`static const NeedleVec NEEDLES[] = {${needles.join(",\n")}};`);
  // live parsing + unit conversion: a fixed document through the US boost/oil/coolant faces
  const live = { seq: 7, channels: [
    { key: "OIL_PRESSURE", base: 3.25, health: "ok", severity: 2 },
    { key: "COOLANT_TEMP", base: 91.5, health: "ok", severity: 0 },
    { key: "EGT", base: null, health: "fault", severity: 0 }],
    derived: { boost: { bar: 0.62 }, vacuum: { bar: null }, engineHours: { hours: 1234.5 } } };
  L.push(`static const char LIVE_JSON[] = ${JSON.stringify(JSON.stringify(live))};`);
  const parses = [];
  for (const [us, g] of [["us", "oil_pressure"], ["us", "coolant"], ["metric", "egt"], ["us", "boost"], ["metric", "vacuum"], ["metric", "combination"], ["metric", "trans_temp"], ["metric", "speed"]]) {
    const lay = E.layoutGauge({ master, display: d, gauge: E.resolveGauge(catalog, g), theme: sig, catalog, units: UNIT_SETS[us] });
    lay.bindings.forEach((b, i) => {
      const s = E.bindingState(b, live);
      parses.push(`{${faceIndex(us, g, "omobd_signature")},${i},${s.value === null ? "NAN" : f(s.value)},${HEALTH[s.health]},${s.severity}}`);
    });
  }
  L.push("struct ParseVec { int face; int binding; float value; int health; int severity; };");
  L.push(`static const ParseVec PARSES[] = {${parses.join(",\n")}};`);
  // simulation
  const sims = [];
  scenarios.scenarios.forEach((sc, si) => {
    for (const t of [0, 3.5, 12, 55, 97.25]) {
      const live2 = liveAt(sc, t);
      for (const [us, g] of [["metric", "boost"], ["us", "oil_pressure"], ["metric", "egt"], ["metric", "coolant"]]) {
        const lay = E.layoutGauge({ master, display: d, gauge: E.resolveGauge(catalog, g), theme: sig, catalog, units: UNIT_SETS[us] });
        const s = live2 ? E.bindingState(lay.bindings[0], live2) : null;
        sims.push(`{${si},${f(t)},${faceIndex(us, g, "omobd_signature")},${live2 ? 1 : 0},${!s || s.value === null ? "NAN" : f(s.value)},${s ? HEALTH[s.health] : 0},${s ? s.severity : 0}}`);
      }
    }
  });
  L.push("struct SimVec { int scenario; float t; int face; int online; float value; int health; int severity; };");
  L.push(`static const SimVec SIMS[] = {${sims.join(",\n")}};`);
  L.push("}  // namespace vec", "");
  return { "firmware/test/test_core/vectors.h": L.join("\n") };
}

// ------------------------------------------------------------ main ----
export function buildOutputs(src) { return { ...previews(src), ...firmwareHeader(src), ...parityVectors(src) }; }

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
const src = loadAll();
const errs = validate(src);
if (errs.length) {
  console.error(`smart-gauges: ${errs.length} problem(s)`);
  for (const e of errs.slice(0, 50)) console.error("  " + e);
  process.exit(1);
}
const outputs = buildOutputs(src);
const previewDir = join(ROOT, "artwork/generated/previews");
if (CHECK) {
  const stale = Object.entries(outputs).filter(([p, s]) => !existsSync(join(ROOT, p)) || readFileSync(join(ROOT, p), "utf8") !== s).map(([p]) => p);
  if (stale.length) { console.error(`smart-gauges: ${stale.length} generated file(s) out of date, run node smart-gauges/tools/build-assets.mjs:\n  ${stale.slice(0, 10).join("\n  ")}`); process.exit(1); }
  console.log(`smart-gauges: sources valid, ${Object.keys(outputs).length} generated files up to date`);
} else {
  if (existsSync(previewDir)) rmSync(previewDir, { recursive: true });
  for (const [p, s] of Object.entries(outputs)) { mkdirSync(dirname(join(ROOT, p)), { recursive: true }); writeFileSync(join(ROOT, p), s); }
  console.log(`smart-gauges: sources valid, wrote ${Object.keys(outputs).length} files`);
}
}
void readdirSync;
