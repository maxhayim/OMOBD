# Smart gauge rendering, themes and designer

One master design, one engine, every size. Code: `smart-gauges/`.

## Master design

`smart-gauges/design/master.json` is the authoritative artwork. It is
procedural: proportions on a **1000 × 1000 unit canvas** (centre 500,500,
radius 500), not pixels. Angles are degrees with 0 at 3 o'clock, clockwise.

For a display of width W and height H:

```
scale  = min(W, H) / 1000          px per master unit
offset = ((W − size)/2 + dx, (H − size)/2 + dy)   per-display alignment (hardware/displays.json "offset")
visible radius = safeRadius × scale                 bezel / overscan compensation
px per mm      = size / nominal diameter (mm)       readability checks
```

Layers, in drawing order, each with its own geometry in master units and its
own on/off switch per theme:

1 background · 2 outer bezel · 3 inner bezel · 4 dial face · 5–7 major,
intermediate and minor ticks · 8 numerals · 9–10 warning and critical zones ·
11 label · 12 units · 13 secondary text · 14 digital readout · 15 needle ·
16 needle shadow · 17 needle cap · 18 warning line · 19 connection status ·
20 touch regions.

The same layers draw four gauge types: **dial** (analog with readout),
**digital** (large number with progress ring), **clock** (two hands) and
**combo** (several sub-dials in one face, each scaled from its own radius,
like the W123 left instrument).

### Responsive rules (automatic, per display)

- Text has a **physical minimum** (numerals 2.4 mm, labels 2.0 mm, readout 4.0 mm). Smaller text is enlarged.
- Numerals that then collide are thinned (every 2nd, every 3rd…), except labelled ones (E, 1/2, F).
- Each numeral sits inside the major ticks by its own width, so wide numbers like `1.2` never touch a tick.
- Minor and intermediate ticks closer than 0.7 mm are dropped.
- The readout shrinks (not below its minimum) and then moves up towards the hub until it clears the numerals.
- Labels fall back to a short form (`WATER` → `TEMP`), then are omitted and reported.
- The connection dot moves to the first free position.
- Line widths never drop below 1 px; menu touch targets must be at least 9 mm.

Every reduction is listed in the layout (`reductions`) and shown in the
designer. `checkLayout()` then fails any layout with clipped text, overlaps,
undersized text, a needle longer than the visible radius or small touch targets.
CI runs every gauge × theme × display × unit set (1,190 layouts).

### Fitting a display

`hardware/displays.json` per display: `width`, `height`, `nominalDiameterMm`,
`safeRadius` (master units; lower it if a bezel hides the edge), `offset`
(px, for a panel that isn't centred), `rotation`. Once active areas are
measured, replace the advertised diameter with the measured one.

## Pipeline

```
design/, gauges/, themes/, hardware/, profiles/, simulation/
        │
        ▼  engine/gauge-engine.mjs  (layoutGauge → display list; checkLayout; renderSVG)
        │
        ├── designer/ (browser, live)
        └── tools/build-assets.mjs
              ├── artwork/generated/previews/**.svg       visual regression previews
              ├── firmware/src/generated/gauge_assets.h   display lists, 1/4-px fixed point
              └── firmware/test/test_core/vectors.h       JS results the C++ must reproduce
```

ESP32-S3 can't afford a vector/SVG renderer at 466×466 and 30 fps, and
doesn't need one: the generator does the layout once, at build time. The
firmware gets a list of primitives (circle, ring, arc, thick line, text), draws
the static ones once into a background buffer in PSRAM, then per frame
copies it and draws only the dynamic parts (needles, rings, numbers, status)
with an anti-aliased rasteriser. Needle geometry, value mapping, unit
conversion and simulation are checked against the JS engine by generated
parity vectors in the firmware's host tests.

Generated files are committed and **CI fails if they are stale**. Never edit
them by hand; edit the sources and run:

```bash
node smart-gauges/tools/build-assets.mjs          # validate + regenerate
node smart-gauges/tools/build-assets.mjs --check  # CI: validate + fail if stale
node --test smart-gauges/tests/*.test.mjs         # engine tests
```

Not done yet: partial-screen updates, double-buffered DMA flush, LVGL. The
firmware flushes the whole frame; its frame rate on hardware is unmeasured.

## Themes

`smart-gauges/themes/*.json`: colours, font, needle style (taper, bar, line),
scale factors (numerals, label, readout, ticks) and layer switches. Every theme
works with every gauge, display and vehicle. CI checks text contrast against
the dial (≥ 4.5:1) and ticks/needle/warning colours (≥ 3:1).

| Theme | Look |
|---|---|
| `omobd_signature` | Original OMOBD: black dial, white markings, cyan needle and label |
| `mercedes_classic` | Period-inspired classic Mercedes-Benz / VDO-era: white markings, orange needle, warm readout |
| `jeep_yj_classic` | Period-inspired YJ: bold white markings, bar needle |
| `redline` | Black/white with red accents and needle (to sit beside black-and-red aftermarket gauges) |
| `modern_digital` | Minimal, no bezels, thin ticks, large numbers |
| `off_road` | Maximum contrast, big type, no minor ticks, thick needle |
| `night` | Red/amber on true black (AMOLED pixels off), no bezels |

All artwork is original and drawn by the engine; no manufacturer logos or
copied dial artwork. Fonts are named by family, using the system's (designer)
or the firmware's built-in font; no font files are bundled.

Night use: pick the Night theme and lower brightness (swipe down). Automatic
night switching (light sensor or time) is not implemented.

AMOLED burn-in: the firmware shifts the whole image by one pixel every three
minutes. Static-element dimming, screen savers and automatic brightness
reduction are not implemented yet.

## Designer

```bash
python3 -m http.server 8000      # from the repository root
open http://localhost:8000/smart-gauges/designer/
```

What it does, all with the same engine and files as the firmware:

- Pick vehicle profile, gauge position, measurement, theme, units, display
  (or all five sizes side by side, drawn to scale by advertised size).
- Simulated data: scenarios (warm-up drive, sensor faults, controller warning/alarm, link loss)
  with play/pause and a time slider; manual value; forced severity; forced stale.
  Everything is marked SIM.
- Touch simulation buttons doing what the firmware does (next, analog/digital, brightness).
- Edit theme colours, needle style and scales; edit the master design's key
  proportions; edit a gauge definition as JSON. All previews update at once.
- Export theme, master or gauge catalogue JSON; import any of them.
- Layout check and reductions for every size.
- Dashboard previews: YJ five-gauge panel, YJ seven instruments, W123 three-instrument
  cluster, W123 vent, standalone 52 mm (simple representative panels, original artwork).

Exported files go back into `smart-gauges/`, then run `build-assets.mjs` so previews and firmware follow.

## Adding things

| To add | Do this |
|---|---|
| A display | Entry in `hardware/displays.json`; run the generator (every gauge is laid out and checked for it). Firmware support is separate (board pins, drivers). |
| A vehicle | Profile JSON in `profiles/<group>/`, `extends` an existing one. |
| A measurement | Entry in `gauges/gauges.json`: `source.key` (an `/api/live` key), `quantity`, per-unit display scale. No thresholds. |
| A theme | JSON in `themes/` (copy one); the contrast check runs in CI. |
