// OMOBD Smart Gauge engine: the one shared renderer.
//
// layoutGauge() turns (master design, display, gauge definition, theme) into
// a resolution-specific display list: static primitives (face, ticks,
// numerals, labels) plus dynamic elements (needles, readouts, progress rings)
// in pixel coordinates. Everything scales from the master design's 1000-unit
// canvas; nothing is drawn per resolution by hand.
//
// The same display list is
//   - rendered to SVG here (designer previews, visual regression previews),
//   - compiled into a C header by tools/build-assets.mjs for the firmware,
//     whose rasteriser draws exactly these primitives.
//
// Angles: degrees, 0 = 3 o'clock, positive = clockwise (screen coordinates).
// Plain ES module, no dependencies: runs in browsers and in Node.

export const ENGINE_VERSION = 1;

// ---------------------------------------------------------------- units ----
// Conversion from OMOBD /api/live base units (°C, bar, V, rpm, %, h). Factors
// match preOBD's units_registry.cpp so the gauge shows what the unit would.
export const UNIT_CONVERSIONS = {
  temperature: { C: [1, 0], F: [1.8, 32] },
  pressure: { bar: [1, 0], psi: [14.5038, 0], kPa: [100, 0], inHg: [29.53, 0] },
  voltage: { V: [1, 0] },
  rpm: { rpm: [1, 0] },
  percent: { "%": [1, 0] },
  hours: { h: [1, 0] },
  // Speed has no base unit in preOBD yet; km/h is assumed for simulation only.
  speed: { "km/h": [1, 0], mph: [0.621371, 0] },
};

export function convertFromBase(quantity, unit, base) {
  if (base === null || base === undefined || !Number.isFinite(base)) return null;
  const q = UNIT_CONVERSIONS[quantity];
  const f = q && q[unit];
  if (!f) return null;
  return base * f[0] + f[1];
}

export function unitLabel(unit) {
  return { C: "°C", F: "°F" }[unit] || unit;
}

// ---------------------------------------------------------------- maths ----
const rad = (d) => (d * Math.PI) / 180;
const polar = (cx, cy, r, deg) => [cx + r * Math.cos(rad(deg)), cy + r * Math.sin(rad(deg))];
const round2 = (v) => Math.round(v * 100) / 100;

export function valueToAngle(map, v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  const span = map.max - map.min;
  if (!(span > 0)) return map.start;
  let t = (v - map.min) / span;
  t = Math.max(0, Math.min(1, t)); // needle pegs at the stops, never wraps
  return map.start + t * map.sweep;
}

// Multiples of `step` inside [min, max], robust to float noise.
export function scaleSteps(min, max, step) {
  if (!(step > 0)) return [];
  const out = [];
  const first = Math.ceil(min / step - 1e-9);
  const last = Math.floor(max / step + 1e-9);
  for (let i = first; i <= last; i++) out.push(round2(i * step * 1e6) / 1e6);
  return out;
}

function isMultiple(v, step) {
  if (!(step > 0)) return false;
  const q = v / step;
  return Math.abs(q - Math.round(q)) < 1e-6;
}

export function formatValue(v, precision, step) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (step) v = Math.round(v / step) * step;
  return v.toFixed(precision);
}

function numeralText(v, gauge, scale) {
  const labels = gauge.numeralLabels || {};
  if (labels[String(v)] !== undefined) return labels[String(v)];
  const d = gauge.divisor || 1;
  const x = v / d;
  // numerals show the fewest decimals that still distinguish major steps
  const step = scale.major / d;
  const dec = step >= 1 ? 0 : Math.min(2, Math.ceil(-Math.log10(step) - 1e-9));
  return x.toFixed(dec).replace(/^-0(\.0+)?$/, "0");
}

// Rough text box for overlap and clipping checks (font-independent estimate:
// average glyph advance 0.6 em, cap height 0.72 em).
export function textBox(p) {
  const w = p.text.length * p.size * 0.6;
  const h = p.size * 0.72;
  let x0 = p.x - w / 2;
  if (p.anchor === "start") x0 = p.x;
  if (p.anchor === "end") x0 = p.x - w;
  return { x0, x1: x0 + w, y0: p.y - h / 2, y1: p.y + h / 2 };
}
// status dot plus the "SIM" tag drawn above it
export function statusBox(st) {
  const tag = Math.max(st.r * 1.6, 10);
  return { x0: st.x - Math.max(st.r, tag), x1: st.x + Math.max(st.r, tag), y0: st.y - st.r * 2.6 - tag * 0.5, y1: st.y + st.r };
}
const overlaps = (a, b, gap) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;

// ---------------------------------------------------------------- layout ----
// ctx: px helpers bound to one display
function makeCtx(master, display, theme) {
  const size = Math.min(display.width, display.height);
  const s = size / master.canvas; // px per master unit
  const ox = (display.width - size) / 2 + (display.offset ? display.offset[0] : 0);
  const oy = (display.height - size) / 2 + (display.offset ? display.offset[1] : 0);
  const pxPerMm = size / display.nominalDiameterMm;
  const R = master.readability;
  return {
    master, display, theme, s, size, pxPerMm,
    X: (u) => ox + u * s,
    Y: (u) => oy + u * s,
    L: (u) => u * s,
    minPx: (mm) => mm * pxPerMm,
    visibleR: ((display.safeRadius || master.safeRadius) * s),
    cx: ox + master.center[0] * s,
    cy: oy + master.center[1] * s,
    gap: R.textGapPx,
    R,
  };
}

function col(theme, name, fallback) {
  return theme.colors[name] || (fallback && theme.colors[fallback]) || "#ffffff";
}

function text(ctx, layer, role, x, y, size, str, color, minMm, extra = {}) {
  let px = size;
  const min = ctx.minPx(minMm);
  const enlarged = px < min;
  if (enlarged) px = min;
  return Object.assign({ t: "text", layer, role, x: round2(x), y: round2(y), size: Math.ceil(px * 100) / 100, text: str, fill: color, anchor: "middle", weight: ctx.theme.font.weight, enlarged }, extra);
}

// One analog dial (whole face or a combo region). geom: {cx, cy, R} in master units.
function dialLayers(ctx, out, gauge, unit, geom, opt) {
  const { theme, master } = ctx;
  const Ly = master.layers;
  const k = geom.R / master.radius; // sub-dial scale
  const sc = gauge.units[unit];
  const map = { min: sc.min, max: sc.max, start: geom.start ?? gauge.start, sweep: geom.sweep ?? gauge.sweep };
  const cx = ctx.X(geom.cx), cy = ctx.Y(geom.cy);
  const tsc = theme.scale.ticks;
  const part = opt.part;

  // ticks: major > intermediate > minor; minor/intermediate dropped when too dense
  const tickR = ctx.L(Ly.ticksMajor.rOuter * k);
  const angGap = (step) => (step / (map.max - map.min)) * rad(Math.abs(map.sweep)) * tickR; // px between ticks
  const minGap = ctx.minPx(ctx.R.minTickGapMm);
  const kinds = [
    ["ticksMajor", sc.major, "tickMajor"],
    ["ticksIntermediate", sc.intermediate, "tickIntermediate"],
    ["ticksMinor", sc.minor, "tickMinor"],
  ];
  const drawn = new Set();
  for (const [layer, step, color] of kinds) {
    if (!step) continue;
    if (layer !== "ticksMajor" && theme.layers[layer] === false) continue;
    if (layer !== "ticksMajor" && angGap(step) < minGap) { out.reductions.push(`${gauge.id}: ${layer} dropped (${round2(angGap(step))} px apart)`); continue; }
    const spec = Ly[layer];
    const w = Math.max(ctx.R.minLineWidthPx, ctx.L(spec.width * k * tsc));
    for (const v of scaleSteps(sc.min, sc.max, step)) {
      const key = round2(v * 1e4);
      if (drawn.has(key)) continue;
      drawn.add(key);
      const a = valueToAngle(map, v);
      const [x0, y0] = polar(cx, cy, tickR, a);
      const [x1, y1] = polar(cx, cy, tickR - ctx.L(spec.length * k * tsc), a);
      out.prims.push({ t: "line", layer, x0: round2(x0), y0: round2(y0), x1: round2(x1), y1: round2(y1), w: round2(w), fill: col(theme, color) });
    }
  }

  // zones: only from a cited source (gauges.json keeps them empty by policy)
  for (const z of gauge.zones || []) {
    if (!z.source) continue;
    const a0 = valueToAngle(map, z.from), a1 = valueToAngle(map, z.to);
    out.prims.push({ t: "arc", layer: z.level === "critical" ? "zonesCritical" : "zonesWarning", cx: round2(cx), cy: round2(cy),
      r0: round2(ctx.L(Ly.zonesWarning.r0 * k)), r1: round2(ctx.L(Ly.zonesWarning.r1 * k)), a0: round2(Math.min(a0, a1)), a1: round2(Math.max(a0, a1)),
      fill: col(theme, z.level === "critical" ? "severityAlarm" : "severityWarning") });
  }

  // numerals, thinned if they collide after enlargement
  if (theme.layers.numerals !== false) {
    const nsize = ctx.L(Ly.numerals.size * k * theme.scale.numerals);
    const values = scaleSteps(sc.min, sc.max, sc.major);
    for (let every = 1; every <= values.length; every++) {
      const prims = [];
      values.forEach((v, i) => {
        const labelled = (gauge.numeralLabels || {})[String(v)] !== undefined;
        if (i % every !== 0 && !labelled) return;
        const a = valueToAngle(map, v);
        const str = numeralText(v, gauge, sc);
        // keep each numeral's box inside the major ticks: wide numerals sit further in
        const probe = text(ctx, "numerals", "numeral", 0, 0, nsize, str, "", ctx.R.minNumeralMm);
        const b = textBox(probe);
        const extent = Math.abs(Math.cos(rad(a))) * (b.x1 - b.x0) / 2 + Math.abs(Math.sin(rad(a))) * (b.y1 - b.y0) / 2;
        const tickInner = ctx.L((Ly.ticksMajor.rOuter - Ly.ticksMajor.length * theme.scale.ticks) * k);
        const r = Math.min(ctx.L(Ly.numerals.r * k), tickInner - ctx.gap * 2 - extent);
        const [x, y] = polar(cx, cy, r, a);
        prims.push(text(ctx, "numerals", "numeral", x, y, nsize, str, col(theme, "numerals"), ctx.R.minNumeralMm));
      });
      // with a full 360 sweep the last numeral sits on the first
      if (Math.abs(map.sweep) >= 360 && prims.length > 1) prims.pop();
      const boxes = prims.map(textBox);
      let clash = false;
      for (let i = 0; i < boxes.length && !clash; i++) for (let j = i + 1; j < boxes.length; j++) if (overlaps(boxes[i], boxes[j], ctx.gap)) { clash = true; break; }
      if (!clash || every === values.length) {
        if (every > 1) out.reductions.push(`${gauge.id}: numerals thinned to every ${every}`);
        out.prims.push(...prims);
        break;
      }
    }
  }

  // label / units / secondary
  if (theme.layers.label !== false && gauge.label) {
    const y = geom.cy + (geom.labelDy !== undefined ? geom.labelDy : (Ly.label.y - master.center[1]) * k);
    // try the full label, then the short one; drop it (and say so) if both collide
    const others = out.prims.filter((p) => p.t === "text" && p.role === "numeral").map(textBox);
    let placed = false;
    for (const str of [gauge.label, gauge.short].filter(Boolean)) {
      const lp = text(ctx, "label", "label", cx, ctx.Y(y), ctx.L(Ly.label.size * k * theme.scale.label), str, col(theme, "label"), ctx.R.minLabelMm);
      if (!others.some((b) => overlaps(textBox(lp), b, ctx.gap))) { out.prims.push(lp); placed = true; break; }
    }
    if (!placed) out.reductions.push(`${gauge.id}: label omitted (no room)`);
  }
  if (!part && theme.layers.units !== false) {
    out.prims.push(text(ctx, "units", "units", cx, ctx.Y(Ly.units.y), ctx.L(Ly.units.size * theme.scale.label), unitLabel(unit), col(theme, "units"), ctx.R.minLabelMm));
  }
  if (!part && theme.layers.secondary !== false && gauge.secondary) {
    out.prims.push(text(ctx, "secondary", "secondary", cx, ctx.Y(Ly.secondary.y), ctx.L(Ly.secondary.size), gauge.secondary, col(theme, "secondary"), ctx.R.minLabelMm));
  }

  // dynamic: needle (+ shadow, cap) and digital readout
  const nd = Ly.needle;
  out.needles.push({
    bind: opt.bind, layer: "needle", style: theme.needle.style, map,
    cx: round2(cx), cy: round2(cy),
    length: round2(ctx.L(nd.length * k)), tail: round2(ctx.L(nd.tail * k)),
    wBase: round2(Math.max(2, ctx.L(nd.widthBase * k))), wTip: round2(Math.max(1, ctx.L(nd.widthTip * k))),
    fill: col(theme, "needle"),
    shadow: theme.layers.needleShadow !== false ? { dx: round2(ctx.L(Ly.needleShadow.dx * k)), dy: round2(ctx.L(Ly.needleShadow.dy * k)), fill: col(theme, "needleShadow") } : null,
    cap: theme.layers.needleCap !== false ? { r: round2(ctx.L(Ly.needleCap.r * k)), ring: round2(ctx.L(Ly.needleCap.ring * k)), fill: col(theme, "cap"), ringFill: col(theme, "capRing") } : null,
  });
  if (!part && theme.layers.readout !== false && geom.readout !== false) {
    const rs = text(ctx, "readout", "readout", cx, ctx.Y(Ly.readout.y), ctx.L(Ly.readout.size * theme.scale.readout), "8".repeat(readoutWidth(sc)), col(theme, "readout"), ctx.R.minReadoutMm);
    // shrink the readout (not below the readable minimum) until it clears the scale numerals
    const others = out.prims.filter((p) => p.t === "text").map(textBox);
    const minR = ctx.minPx(ctx.R.minReadoutMm);
    while (others.some((b) => overlaps(textBox(rs), b, ctx.gap)) && rs.size * 0.95 >= minR) rs.size = round2(rs.size * 0.95);
    // still clashing at the minimum size: move it up towards the needle cap
    const capBottom = cy + ctx.L((Ly.needleCap.r + Ly.needleCap.ring) * k) + ctx.gap;
    while (others.some((b) => overlaps(textBox(rs), b, ctx.gap)) && textBox(rs).y0 - ctx.L(4) > capBottom) rs.y = round2(rs.y - ctx.L(4));
    out.readouts.push({ bind: opt.bind, x: rs.x, y: rs.y, size: rs.size, fill: rs.fill, anchor: "middle", precision: sc.precision ?? 0, step: sc.step || 0, sample: rs.text, weight: rs.weight });
  }
  return map;
}

function readoutWidth(sc) {
  const lim = Math.max(Math.abs(sc.min), Math.abs(sc.max));
  const intDigits = Math.max(1, Math.floor(Math.log10(Math.max(1, lim))) + 1);
  return intDigits + (sc.precision ? sc.precision + 1 : 0) + (sc.min < 0 ? 1 : 0);
}

function faceLayers(ctx, out) {
  const { theme, master } = ctx;
  const Ly = master.layers;
  const cx = ctx.cx, cy = ctx.cy;
  out.prims.push({ t: "circle", layer: "background", cx, cy, r: round2(ctx.L(Ly.background.r)), fill: col(theme, "background") });
  if (theme.layers.bezelOuter !== false) out.prims.push({ t: "ring", layer: "bezelOuter", cx, cy, r0: round2(ctx.L(Ly.bezelOuter.r0)), r1: round2(ctx.L(Ly.bezelOuter.r1)), fill: col(theme, "bezelOuter") });
  if (theme.layers.bezelInner !== false) out.prims.push({ t: "ring", layer: "bezelInner", cx, cy, r0: round2(ctx.L(Ly.bezelInner.r0)), r1: round2(ctx.L(Ly.bezelInner.r1)), fill: col(theme, "bezelInner") });
  out.prims.push({ t: "circle", layer: "face", cx, cy, r: round2(ctx.L(Ly.face.r)), fill: col(theme, "face") });
}

function statusLayers(ctx, out) {
  const { master, theme } = ctx;
  const Ly = master.layers;
  if (theme.layers.connection !== false) {
    // first candidate position (bottom gap, then just below the hub) that clears all text
    const r = Math.max(3, ctx.L(Ly.connection.r));
    const texts = out.prims.filter((p) => p.t === "text").map(textBox).concat(out.readouts.map((x) => textBox({ ...x, text: x.sample })));
    for (const yu of [Ly.connection.y, 700, 620]) {
      const st = { x: round2(ctx.cx), y: round2(ctx.Y(yu)), r: round2(r) };
      if (!texts.some((b) => overlaps(statusBox(st), b, ctx.gap))) { out.status = st; break; }
    }
    if (!out.status) out.reductions.push(`${out.gauge}: connection indicator omitted (no room)`);
  }
  if (theme.layers.warning !== false) {
    const w = text(ctx, "warning", "warning", ctx.cx, ctx.Y(Ly.warning.y), ctx.L(Ly.warning.size), "ALARM", col(theme, "severityAlarm"), ctx.R.minLabelMm);
    out.warning = { x: w.x, y: w.y, size: w.size, weight: w.weight };
  }
}

// Touch regions: whole face = gestures; settings uses four quadrant targets.
function touchRegions(ctx, out) {
  const r = ctx.visibleR;
  out.touch = [
    { id: "face", shape: "circle", cx: ctx.cx, cy: ctx.cy, r: round2(r) },
    ...["top", "right", "bottom", "left"].map((id, i) => {
      const a = -90 + i * 90;
      const [x, y] = polar(ctx.cx, ctx.cy, r * 0.62, a);
      return { id: `menu.${id}`, shape: "circle", cx: round2(x), cy: round2(y), r: round2(r * 0.3) };
    }),
  ];
}

export function resolveGauge(catalog, id) {
  const g = catalog.gauges.find((x) => x.id === id);
  if (!g) throw new Error(`unknown gauge '${id}'`);
  return g;
}

export function defaultUnit(gauge, prefs = {}) {
  const units = Object.keys(gauge.units || {});
  const want = gauge.source && prefs[gauge.source.quantity];
  return units.includes(want) ? want : units[0];
}

/**
 * Lay out one gauge for one display.
 * @param {object} a  {master, display, gauge, theme, catalog, units?: {quantity: unit}}
 */
export function layoutGauge(a) {
  const { master, display, gauge, theme, catalog } = a;
  const prefs = a.units || {};
  const ctx = makeCtx(master, display, theme);
  const out = {
    engine: ENGINE_VERSION, display: display.id, width: display.width, height: display.height,
    gauge: gauge.id, theme: theme.id, type: gauge.type, scale: round2(ctx.s * 1000) / 1000,
    pxPerMm: Math.round(ctx.pxPerMm * 1e4) / 1e4, cx: round2(ctx.cx), cy: round2(ctx.cy), visibleR: round2(ctx.visibleR),
    prims: [], needles: [], readouts: [], rings: [], bindings: [], reductions: [],
  };
  faceLayers(ctx, out);

  const bind = (g, unit) => {
    out.bindings.push({ gauge: g.id, key: g.source.key, field: g.source.field, quantity: g.source.quantity, unit, calculated: !!g.calculated, verified: g.source.verified !== false });
    return out.bindings.length - 1;
  };

  if (gauge.type === "dial") {
    const unit = defaultUnit(gauge, prefs);
    dialLayers(ctx, out, gauge, unit, { cx: master.center[0], cy: master.center[1], R: master.radius }, { bind: bind(gauge, unit) });
  } else if (gauge.type === "combo") {
    for (const p of gauge.parts) {
      const g = resolveGauge(catalog, p.gauge);
      const reg = master.combo.regions[p.region];
      const unit = defaultUnit(g, prefs);
      dialLayers(ctx, out, g, unit, reg, { bind: bind(g, unit), part: true });
    }
  } else if (gauge.type === "digital") {
    const unit = defaultUnit(gauge, prefs);
    const sc = gauge.units[unit];
    const D = master.digital;
    const b = bind(gauge, unit);
    if (gauge.start !== undefined && Number.isFinite(sc.max)) {
      out.rings.push({ bind: b, cx: round2(ctx.cx), cy: round2(ctx.cy), r0: round2(ctx.L(D.ring.r0)), r1: round2(ctx.L(D.ring.r1)),
        map: { min: sc.min, max: sc.max, start: gauge.start, sweep: gauge.sweep }, fill: col(theme, "ring", "needle"), track: col(theme, "ringTrack", "bezelInner") });
    }
    if (gauge.label) out.prims.push(text(ctx, "label", "label", ctx.cx, ctx.Y(D.label.y), ctx.L(D.label.size * theme.scale.label), gauge.label, col(theme, "label"), ctx.R.minLabelMm));
    out.prims.push(text(ctx, "units", "units", ctx.cx, ctx.Y(D.units.y), ctx.L(D.units.size * theme.scale.label), unitLabel(unit), col(theme, "units"), ctx.R.minLabelMm));
    const rs = text(ctx, "readout", "readout", ctx.cx, ctx.Y(D.readout.y), ctx.L(D.readout.size * theme.scale.readout), "8".repeat(Math.min(7, readoutWidth(sc))), col(theme, "readout"), ctx.R.minReadoutMm);
    // shrink to fit the visible circle
    while (textBox(rs).x1 - textBox(rs).x0 > ctx.visibleR * 1.5 && rs.size > ctx.minPx(ctx.R.minReadoutMm)) rs.size = round2(rs.size * 0.95);
    out.readouts.push({ bind: b, x: rs.x, y: rs.y, size: rs.size, fill: rs.fill, anchor: "middle", precision: sc.precision ?? 0, step: sc.step || 0, sample: rs.text, weight: rs.weight });
  } else if (gauge.type === "clock") {
    const C = master.clock;
    const map = { min: 0, max: 12, start: -90, sweep: 360 };
    const tickR = ctx.L(master.layers.ticksMajor.rOuter);
    for (let i = 0; i < 60; i++) {
      const major = i % 5 === 0;
      const spec = master.layers[major ? "ticksMajor" : "ticksMinor"];
      if (!major && theme.layers.ticksMinor === false) continue;
      const a = -90 + i * 6;
      const [x0, y0] = polar(ctx.cx, ctx.cy, tickR, a);
      const [x1, y1] = polar(ctx.cx, ctx.cy, tickR - ctx.L(spec.length * theme.scale.ticks), a);
      out.prims.push({ t: "line", layer: major ? "ticksMajor" : "ticksMinor", x0: round2(x0), y0: round2(y0), x1: round2(x1), y1: round2(y1), w: round2(Math.max(1, ctx.L(spec.width * theme.scale.ticks))), fill: col(theme, major ? "tickMajor" : "tickMinor") });
    }
    if (theme.layers.numerals !== false) for (let h = 1; h <= 12; h++) {
      const [x, y] = polar(ctx.cx, ctx.cy, ctx.L(C.numerals.r), -90 + h * 30);
      out.prims.push(text(ctx, "numerals", "numeral", x, y, ctx.L(C.numerals.size * theme.scale.numerals), String(h), col(theme, "numerals"), ctx.R.minNumeralMm));
    }
    const b = out.bindings.push({ gauge: gauge.id, key: "local.clock", quantity: "time", unit: "time", calculated: false, verified: true }) - 1;
    for (const [hand, field, max] of [["hourHand", "hour", 12], ["minuteHand", "minute", 60]]) {
      const H = C[hand];
      out.needles.push({ bind: b, field, layer: "needle", style: "taper", map: { min: 0, max, start: -90, sweep: 360 },
        cx: round2(ctx.cx), cy: round2(ctx.cy), length: round2(ctx.L(H.length)), tail: round2(ctx.L(40)),
        wBase: round2(Math.max(2, ctx.L(H.widthBase))), wTip: round2(Math.max(1, ctx.L(H.widthTip))), fill: col(theme, field === "hour" ? "tickMajor" : "needle"),
        shadow: null, cap: field === "minute" ? { r: round2(ctx.L(master.layers.needleCap.r * 0.8)), ring: round2(ctx.L(8)), fill: col(theme, "cap"), ringFill: col(theme, "capRing") } : null });
    }
    void map;
  } else {
    throw new Error(`gauge type '${gauge.type}' not supported`);
  }
  statusLayers(ctx, out);
  touchRegions(ctx, out);
  return out;
}

// ---------------------------------------------------------------- checks ----
// Returns a list of problems; empty = layout acceptable.
export function checkLayout(lay, master) {
  const problems = [];
  const R = master.readability;
  const pxmm = lay.pxPerMm;
  const texts = lay.prims.filter((p) => p.t === "text");
  const all = texts.concat(lay.readouts.map((r) => ({ ...r, text: r.sample, role: "readout" })));
  for (const p of all) {
    const b = textBox(p);
    for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) {
      if (Math.hypot(x - lay.cx, y - lay.cy) > lay.visibleR + 0.5) { problems.push(`clipped ${p.role} '${p.text}'`); break; }
    }
    const minMm = p.role === "numeral" ? R.minNumeralMm : p.role === "readout" ? R.minReadoutMm : R.minLabelMm;
    if (p.size + 1e-6 < minMm * pxmm) problems.push(`small ${p.role} '${p.text}' ${p.size}px`);
  }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    if (overlaps(textBox(all[i]), textBox(all[j]), 0)) problems.push(`overlap ${all[i].role} '${all[i].text}' / ${all[j].role} '${all[j].text}'`);
  }
  if (lay.status) for (const p of all) if (overlaps(statusBox(lay.status), textBox(p), 0)) problems.push(`status indicator overlaps ${p.role} '${p.text}'`);
  for (const n of lay.needles) if (n.length > lay.visibleR) problems.push(`needle longer than visible radius`);
  for (const t of lay.touch) if (t.id.startsWith("menu.") && (2 * t.r) / pxmm < R.minTouchMm) problems.push(`touch target ${t.id} ${round2((2 * t.r) / pxmm)} mm`);
  return problems;
}

// ---------------------------------------------------------------- state ----
// Live state per binding: {value (display units), health, severity, stale, simulated}
export function bindingState(binding, live, now = Date.now(), utc = false) {
  if (binding.key === "local.clock") {
    const d = new Date(now);
    const h = utc ? d.getUTCHours() : d.getHours(), m = utc ? d.getUTCMinutes() : d.getMinutes(), sec = utc ? d.getUTCSeconds() : d.getSeconds();
    return { hour: (h % 12) + m / 60, minute: m + sec / 60, health: "ok", severity: 0 };
  }
  if (!binding.verified) return { value: null, health: "unverified", severity: 0 };
  if (!live) return { value: null, health: "no_data", severity: 0 };
  let base = null, health = "no_reading", severity = 0;
  if (binding.key.startsWith("derived.")) {
    const d = (live.derived || {})[binding.key.slice(8)];
    if (!d) return { value: null, health: "not_fitted", severity: 0 };
    base = d[binding.field];
    health = base === null || base === undefined ? "no_reading" : "ok";
  } else {
    const c = (live.channels || []).find((x) => x.key === binding.key);
    if (!c) return { value: null, health: "not_fitted", severity: 0 };
    base = c.health === "ok" ? c.base : null;
    health = c.health; severity = c.severity || 0;
  }
  return { value: convertFromBase(binding.quantity, binding.unit, base), health, severity };
}

// ---------------------------------------------------------------- SVG ----
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function arcPath(cx, cy, r0, r1, a0, a1) {
  if (a1 - a0 >= 359.99) a1 = a0 + 359.99;
  const large = a1 - a0 > 180 ? 1 : 0;
  const [x0, y0] = polar(cx, cy, r1, a0), [x1, y1] = polar(cx, cy, r1, a1);
  const [x2, y2] = polar(cx, cy, r0, a1), [x3, y3] = polar(cx, cy, r0, a0);
  const f = (v) => round2(v);
  return `M${f(x0)} ${f(y0)}A${r1} ${r1} 0 ${large} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 ${large} 0 ${f(x3)} ${f(y3)}Z`;
}

export function needlePolygon(n, angle) {
  const a = rad(angle), ux = Math.cos(a), uy = Math.sin(a), px = -uy, py = ux;
  const tipX = n.cx + ux * n.length, tipY = n.cy + uy * n.length;
  const tailX = n.cx - ux * n.tail, tailY = n.cy - uy * n.tail;
  const hb = n.wBase / 2, ht = n.wTip / 2;
  if (n.style === "line") return [[tailX + px * ht, tailY + py * ht], [tipX + px * ht, tipY + py * ht], [tipX - px * ht, tipY - py * ht], [tailX - px * ht, tailY - py * ht]];
  if (n.style === "bar") return [[tailX + px * hb, tailY + py * hb], [tipX + px * hb * 0.8, tipY + py * hb * 0.8], [tipX - px * hb * 0.8, tipY - py * hb * 0.8], [tailX - px * hb, tailY - py * hb]];
  return [[tailX + px * hb * 0.7, tailY + py * hb * 0.7], [n.cx + px * hb, n.cy + py * hb], [tipX + px * ht, tipY + py * ht], [tipX - px * ht, tipY - py * ht], [n.cx - px * hb, n.cy - py * hb], [tailX - px * hb * 0.7, tailY - py * hb * 0.7]];
}

function svgPrim(p, font) {
  switch (p.t) {
    case "circle": return `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" fill="${p.fill}"/>`;
    case "ring": return `<circle cx="${p.cx}" cy="${p.cy}" r="${round2((p.r0 + p.r1) / 2)}" fill="none" stroke="${p.fill}" stroke-width="${round2(p.r1 - p.r0)}"/>`;
    case "arc": return `<path d="${arcPath(p.cx, p.cy, p.r0, p.r1, p.a0, p.a1)}" fill="${p.fill}"/>`;
    case "line": return `<line x1="${p.x0}" y1="${p.y0}" x2="${p.x1}" y2="${p.y1}" stroke="${p.fill}" stroke-width="${p.w}" stroke-linecap="butt"/>`;
    case "text": return `<text x="${p.x}" y="${p.y}" font-size="${p.size}" fill="${p.fill}" text-anchor="${p.anchor}" dominant-baseline="central" font-family="${esc(font.family)}" font-weight="${p.weight}">${esc(p.text)}</text>`;
    default: return "";
  }
}

const HEALTH_TEXT = { no_reading: "NO SIGNAL", fault: "FAULT", out_of_range: "RANGE", disabled: "OFF", not_fitted: "NOT FITTED", no_data: "NO DATA", unverified: "NO SOURCE" };

/**
 * Render a layout with live state to an SVG string.
 * state: {parts: [bindingState...], stale: bool, connected: bool, simulated: bool}
 */
export function renderSVG(lay, theme, state = {}) {
  const parts = state.parts || [];
  const W = lay.width, H = lay.height;
  // clip ids must be unique when several gauges share one HTML page
  const clip = `vis-${String(state.uid ?? `${lay.display}-${lay.gauge}-${lay.theme}`).replace(/[^\w-]/g, "_")}`;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(lay.gauge)} gauge">`,
    `<defs><clipPath id="${clip}"><circle cx="${lay.cx}" cy="${lay.cy}" r="${Math.min(W, H) / 2}"/></clipPath></defs>`,
    `<rect width="${W}" height="${H}" fill="#000"/>`, `<g clip-path="url(#${clip})">`];
  for (const p of lay.prims) out.push(svgPrim(p, theme.font));
  const stale = !!state.stale;
  const dim = theme.colors.stale;
  for (const r of lay.rings) {
    out.push(`<path d="${arcPath(r.cx, r.cy, r.r0, r.r1, r.map.start, r.map.start + r.map.sweep)}" fill="${r.track}"/>`);
    const s = parts[r.bind] || {};
    const a = valueToAngle(r.map, s.value);
    if (a !== null && !stale && a > r.map.start + 0.5) out.push(`<path d="${arcPath(r.cx, r.cy, r.r0, r.r1, r.map.start, a)}" fill="${sevColor(theme, s.severity, r.fill)}"/>`);
  }
  for (const n of lay.needles) {
    const s = parts[n.bind] || {};
    const v = n.field ? s[n.field] : s.value;
    const a = valueToAngle(n.map, v);
    const fill = stale || a === null ? dim : sevColor(theme, s.severity, n.fill);
    const ang = a === null ? n.map.start : a; // no data: rest at the stop, greyed
    if (n.shadow && !stale && a !== null) {
      const sh = needlePolygon({ ...n, cx: n.cx + n.shadow.dx, cy: n.cy + n.shadow.dy }, ang);
      out.push(`<polygon points="${sh.map((q) => q.map(round2).join(",")).join(" ")}" fill="${n.shadow.fill}" opacity="0.55"/>`);
    }
    out.push(`<polygon points="${needlePolygon(n, ang).map((q) => q.map(round2).join(",")).join(" ")}" fill="${fill}"/>`);
    if (n.cap) out.push(`<circle cx="${n.cx}" cy="${n.cy}" r="${n.cap.r}" fill="${n.cap.fill}" stroke="${n.cap.ringFill}" stroke-width="${n.cap.ring}"/>`);
  }
  for (const r of lay.readouts) {
    const s = parts[r.bind] || {};
    let txt = formatValue(s.value, r.precision, r.step);
    if (s.value === null || s.value === undefined) txt = HEALTH_TEXT[s.health] ? "—" : "—";
    out.push(`<text x="${r.x}" y="${r.y}" font-size="${r.size}" fill="${stale ? dim : sevColor(theme, s.severity, r.fill)}" text-anchor="middle" dominant-baseline="central" font-family="${esc(theme.font.family)}" font-weight="${r.weight}" style="font-variant-numeric:tabular-nums">${esc(txt)}</text>`);
  }
  // warning line: words, never colour alone
  const worst = parts.reduce((m, s) => Math.max(m, (s && s.severity) || 0), 0);
  const sick = parts.find((s) => s && s.health && s.health !== "ok");
  let msg = null, msgColor = theme.colors.severityWarning;
  if (stale) msg = "NO DATA";
  else if (worst >= 3) { msg = "ALARM"; msgColor = theme.colors.severityAlarm; }
  else if (worst === 2) msg = "WARNING";
  else if (sick) msg = HEALTH_TEXT[sick.health] || null;
  if (msg && lay.warning) out.push(`<text x="${lay.warning.x}" y="${lay.warning.y}" font-size="${lay.warning.size}" fill="${msgColor}" text-anchor="middle" dominant-baseline="central" font-family="${esc(theme.font.family)}" font-weight="700">${msg}</text>`);
  if (lay.status) {
    const c = state.simulated ? theme.colors.simulated : state.connected === false || stale ? theme.colors.statusLost : theme.colors.statusOk;
    out.push(`<circle cx="${lay.status.x}" cy="${lay.status.y}" r="${lay.status.r}" fill="${c}"/>`);
    if (state.simulated) out.push(`<text x="${lay.status.x}" y="${round2(lay.status.y - lay.status.r * 2.6)}" font-size="${round2(Math.max(lay.status.r * 1.6, 10))}" fill="${c}" text-anchor="middle" dominant-baseline="central" font-family="${esc(theme.font.family)}" font-weight="700">SIM</text>`);
  }
  out.push("</g></svg>");
  return out.join("");
}

function sevColor(theme, sev, normal) {
  if (sev >= 3) return theme.colors.severityAlarm;
  if (sev === 2) return theme.colors.severityWarning;
  return normal;
}

// ---------------------------------------------------------------- colour ----
export function contrastRatio(a, b) {
  const lum = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
