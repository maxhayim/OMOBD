# smart-gauges

OMOBD Smart Gauges: round touchscreen gauges drawn from one master design.
Overview and status: [docs/hardware/SMART_GAUGES.md](../docs/hardware/SMART_GAUGES.md).

| Path | What |
|---|---|
| `design/master.json` | **The master artwork**: layer geometry on a 1000-unit canvas, readability rules |
| `gauges/gauges.json` | Gauge definitions: telemetry key, display scales per unit, type |
| `themes/` | Seven themes (colours, needle style, scales, layer switches) |
| `hardware/displays.json` | Display definitions with verified / unverified specs |
| `profiles/{universal,mercedes,jeep-yj}/` | Vehicle profiles: theme, units, gauge positions (OMOBD-G01…G07) |
| `simulation/` | Deterministic scenarios + `/api/live`-shaped generator |
| `engine/gauge-engine.mjs` | The one rendering engine: layout, checks, SVG |
| `designer/` | Browser designer and preview (serve the repo over HTTP) |
| `tools/build-assets.mjs` | Validates sources; generates previews, firmware display lists, parity vectors |
| `artwork/generated/` | Generated previews (do not edit) |
| `firmware/` | ESP32-S3 AMOLED-1.75 display-client firmware (separate PlatformIO project) |
| `tests/` | Engine tests (`node --test`) |

```bash
node smart-gauges/tools/build-assets.mjs           # after editing anything in here
node --test smart-gauges/tests/*.test.mjs
cd smart-gauges/firmware && pio test -e native && pio run
python3 -m http.server 8000   # then open http://localhost:8000/smart-gauges/designer/
```

Docs: [rendering, themes, designer](../docs/omobd/SMART_GAUGE_RENDERING.md) ·
[protocol](../docs/omobd/SMART_GAUGE_PROTOCOL.md) ·
[validation](../docs/testing/SMART_GAUGE_VALIDATION.md).
Same licence as the rest of OMOBD (MIT + NonCommercial, see [LICENSE](../LICENSE)).
