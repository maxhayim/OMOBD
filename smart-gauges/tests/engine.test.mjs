// node --test smart-gauges/tests
import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../engine/gauge-engine.mjs";
import { resolveProfile } from "../engine/profiles.mjs";
import { loadAll } from "../engine/load-node.mjs";
import { liveAt, interp } from "../simulation/sim.mjs";
import { validate, buildOutputs } from "../tools/build-assets.mjs";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../engine/load-node.mjs";

const src = loadAll();
const { master, displays, catalog, themes, profiles, scenarios } = src;
const sig = themes.find((t) => t.id === "omobd_signature");
const gauge = (id) => E.resolveGauge(catalog, id);
const lay = (g, d = displays[0], t = sig, units) => E.layoutGauge({ master, display: d, gauge: gauge(g), theme: t, catalog, units });

test("all sources validate and every layout passes its checks", () => {
  assert.deepEqual(validate(src), []);
});

test("generated previews and firmware header are up to date", () => {
  for (const [p, s] of Object.entries(buildOutputs(src))) {
    assert.ok(existsSync(join(ROOT, p)), `${p} missing: run node smart-gauges/tools/build-assets.mjs`);
    assert.equal(readFileSync(join(ROOT, p), "utf8"), s, `${p} stale: run node smart-gauges/tools/build-assets.mjs`);
  }
});

test("required target resolutions are defined", () => {
  const res = displays.map((d) => `${d.width}x${d.height}`).sort();
  assert.deepEqual(res, ["360x360", "466x466", "480x480", "720x720", "800x800"]);
});

test("geometry is proportional across resolutions (one master artwork)", () => {
  const ref = lay("rpm", displays[0]);
  for (const d of displays) {
    const l = lay("rpm", d);
    const k = Math.min(d.width, d.height) / 1000;
    assert.ok(Math.abs(l.needles[0].length - 420 * k) < 0.02, `${d.id} needle length`);
    assert.ok(Math.abs(l.needles[0].cx - d.width / 2) < 0.02 && Math.abs(l.needles[0].cy - d.height / 2) < 0.02, `${d.id} pivot centred`);
    // major ticks: same count and same angles at every size
    const ticks = (x) => x.prims.filter((p) => p.layer === "ticksMajor").map((p) => Math.round(Math.atan2(p.y0 - x.cy, p.x0 - x.cx) * 1800 / Math.PI));
    assert.deepEqual(ticks(l), ticks(ref), `${d.id} major tick angles`);
  }
});

test("needle angle maps the scale and pegs at the stops", () => {
  const m = { min: 0, max: 5000, start: 135, sweep: 270 };
  assert.equal(E.valueToAngle(m, 0), 135);
  assert.equal(E.valueToAngle(m, 5000), 405);
  assert.equal(E.valueToAngle(m, 2500), 270);
  assert.equal(E.valueToAngle(m, -100), 135, "below min pegs at start");
  assert.equal(E.valueToAngle(m, 9999), 405, "above max pegs at end");
  assert.equal(E.valueToAngle(m, null), null);
  assert.equal(E.valueToAngle(m, NaN), null);
  const neg = { min: -0.2, max: 1.4, start: 135, sweep: 270 };
  assert.ok(Math.abs(E.valueToAngle(neg, 0) - (135 + 270 * 0.125)) < 1e-9, "negative minimum");
});

test("unit conversions match preOBD's units registry", () => {
  const cases = [["temperature", "F", 100, 212], ["temperature", "C", 85, 85], ["pressure", "psi", 1, 14.5038], ["pressure", "kPa", 1.2, 120], ["pressure", "inHg", 1, 29.53], ["voltage", "V", 13.8, 13.8], ["speed", "mph", 100, 62.1371]];
  for (const [q, u, base, want] of cases) assert.ok(Math.abs(E.convertFromBase(q, u, base) - want) < 1e-9, `${q} ${u}`);
  assert.equal(E.convertFromBase("pressure", "psi", null), null);
  assert.equal(E.convertFromBase("pressure", "furlongs", 1), null);
});

test("readout formatting: precision, rounding step, missing values", () => {
  assert.equal(E.formatValue(0.618, 2), "0.62");
  assert.equal(E.formatValue(2347, 0, 10), "2350");
  assert.equal(E.formatValue(-0.04, 1), "-0.0");
  assert.equal(E.formatValue(null, 1), "—");
  assert.equal(E.formatValue(Infinity, 1), "—");
});

test("scale steps are exact despite floating point", () => {
  assert.deepEqual(E.scaleSteps(-0.2, 1.4, 0.2), [-0.2, 0, 0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4]);
  assert.deepEqual(E.scaleSteps(20, 130, 20), [20, 40, 60, 80, 100, 120]);
  assert.deepEqual(E.scaleSteps(0, 1, 0), []);
});

test("small displays drop detail instead of crowding", () => {
  const small = lay("rpm", displays.find((d) => d.width === 360));
  const large = lay("rpm", displays.find((d) => d.width === 800));
  const minor = (x) => x.prims.filter((p) => p.layer === "ticksMinor").length;
  assert.ok(minor(small) <= minor(large));
  assert.ok(small.reductions.length >= large.reductions.length);
});

test("text never falls below the physical minimum", () => {
  for (const d of displays) {
    const l = lay("combination", d);
    for (const p of l.prims.filter((p) => p.t === "text")) assert.ok(p.size >= master.readability.minLabelMm * l.pxPerMm - 0.01, `${d.id} ${p.text}`);
  }
});

test("live state: missing, faulty, unverified and derived values", () => {
  const live = { channels: [{ key: "OIL_PRESSURE", base: 3, health: "ok", severity: 2 }, { key: "EGT", base: null, health: "fault", severity: 0 }], derived: { boost: { bar: 0.5 }, vacuum: { bar: null } } };
  const b = (key, field, quantity, unit, verified = true) => ({ key, field, quantity, unit, verified });
  assert.deepEqual(E.bindingState(b("OIL_PRESSURE", "base", "pressure", "psi"), live), { value: 3 * 14.5038, health: "ok", severity: 2 });
  assert.equal(E.bindingState(b("EGT", "base", "temperature", "C"), live).value, null);
  assert.equal(E.bindingState(b("EGT", "base", "temperature", "C"), live).health, "fault");
  assert.equal(E.bindingState(b("COOLANT_TEMP", "base", "temperature", "C"), live).health, "not_fitted");
  assert.equal(E.bindingState(b("derived.boost", "bar", "pressure", "bar"), live).value, 0.5);
  assert.equal(E.bindingState(b("derived.vacuum", "bar", "pressure", "bar"), live).health, "no_reading");
  assert.equal(E.bindingState(b("VEHICLE_SPEED", "base", "speed", "mph", false), live).health, "unverified");
  assert.equal(E.bindingState(b("OIL_PRESSURE", "base", "pressure", "bar"), null).health, "no_data");
});

test("stale data is never drawn as a current reading", () => {
  const l = lay("boost");
  const svg = E.renderSVG(l, sig, { parts: [{ value: 0.8, health: "ok", severity: 0 }], stale: true });
  assert.match(svg, />NO DATA</);
  assert.ok(svg.includes(sig.colors.stale), "needle greyed");
  assert.ok(!svg.includes(sig.colors.needle + '"/><circle'), "needle not drawn in the live colour");
});

test("warnings come from controller severity, shown in words", () => {
  const l = lay("coolant");
  const warn = E.renderSVG(l, sig, { parts: [{ value: 100, health: "ok", severity: 2 }] });
  const alarm = E.renderSVG(l, sig, { parts: [{ value: 100, health: "ok", severity: 3 }] });
  assert.match(warn, />WARNING</);
  assert.match(alarm, />ALARM</);
  assert.ok(alarm.includes(sig.colors.severityAlarm));
});

test("no gauge ships warning zones without a cited source", () => {
  for (const g of catalog.gauges) for (const z of g.zones || []) assert.ok(z.source, `${g.id}`);
  assert.ok(catalog.gauges.every((g) => !(g.zones || []).length), "policy: zones stay empty until validated");
});

test("menu touch targets are at least the minimum physical size on every display", () => {
  for (const d of displays) {
    const l = lay("rpm", d);
    for (const t of l.touch.filter((t) => t.id.startsWith("menu."))) assert.ok((2 * t.r) / l.pxPerMm >= master.readability.minTouchMm, `${d.id} ${t.id}`);
  }
});

test("rendered SVG is well-formed and clipped to the round display", () => {
  for (const d of displays) for (const g of catalog.gauges) {
    const l = E.layoutGauge({ master, display: d, gauge: g, theme: sig, catalog });
    const svg = E.renderSVG(l, sig, {});
    assert.ok(svg.startsWith("<svg") && svg.endsWith("</svg>"));
    assert.equal((svg.match(/<g/g) || []).length, (svg.match(/<\/g>/g) || []).length);
    assert.match(svg, /<clipPath id="(vis-[\w-]+)">.*clip-path="url\(#\1\)"/);
    assert.ok(!/NaN|undefined/.test(svg), `${d.id}/${g.id} has NaN/undefined`);
  }
});

test("themes are interchangeable across vehicles and displays", () => {
  for (const t of themes) for (const d of displays) {
    const l = E.layoutGauge({ master, display: d, gauge: gauge("rpm"), theme: t, catalog });
    assert.deepEqual(E.checkLayout(l, master), []);
  }
});

test("profiles resolve with inheritance; the YJ OM617 turbo example has seven slots", () => {
  const p = resolveProfile(profiles, "jeep_yj_om617_turbo");
  assert.equal(p.defaults.theme, "redline");
  assert.equal(p.defaults.units.temperature, "F");
  assert.equal(p.defaults.pollMs, 500, "inherited from universal");
  assert.deepEqual(p.slots.map((s) => s.slot), ["G01", "G02", "G03", "G04", "G05", "G06", "G07"]);
  const w = resolveProfile(profiles, "mercedes_w123_vent");
  assert.equal(w.defaults.theme, "mercedes_classic");
  for (const id of ["mercedes_w123", "mercedes_w123_300d", "mercedes_w123_300d_turbo", "mercedes_w123_vent", "mercedes_w123_combination", "mercedes_w123_speedometer", "mercedes_w123_tachometer", "jeep_yj", "jeep_yj_om617_turbo", "jeep_yj_auxiliary", "jeep_yj_center_panel", "jeep_yj_speedometer", "jeep_yj_tachometer"])
    assert.ok(resolveProfile(profiles, id));
  assert.throws(() => resolveProfile([{ id: "a", extends: "b" }, { id: "b", extends: "a" }], "a"), /cycle/);
});

test("simulation is deterministic, looped and labelled", () => {
  const s = scenarios.scenarios[0];
  const strip = (x) => ({ ...x, uptimeMs: 0 }); // uptime keeps counting across loops
  assert.deepEqual(strip(liveAt(s, 55, 1)), strip(liveAt(s, 55 + s.duration, 1)));
  const l = liveAt(s, 55);
  assert.equal(l.simulated, true);
  assert.equal(l.mode, "SIM");
  assert.ok(Math.abs(l.derived.boost.bar - 0.62) < 1e-9);
  assert.equal(interp([[0, 0], [10, 10]], 5), 5);
  const f = scenarios.scenarios.find((x) => x.id === "faults");
  assert.equal(liveAt(f, 12).channels.find((c) => c.key === "OIL_PRESSURE").health, "fault");
  assert.equal(liveAt(f, 12).channels.find((c) => c.key === "OIL_PRESSURE").base, null);
  assert.equal(liveAt(scenarios.scenarios.find((x) => x.id === "link_loss"), 12), null, "offline window");
});
