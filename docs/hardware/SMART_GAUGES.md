# OMOBD Smart Gauges

Round touchscreen gauges that show OMOBD's measurements. Every gauge, from
a 52 mm auxiliary gauge to a 4-inch speedometer, is drawn from **one
master design**, by **one rendering engine**, from **one set of gauge
definitions**. The gauges are display clients: the OMOBD controller stays
the only thing connected to the engine's sensors.

> **Status (2026-12-21): software prototype.** The engine, designer, themes,
> profiles, simulation and the ESP32-S3 1.75-inch firmware exist and pass
> their automated tests. **No display has run on hardware yet, nothing is
> mechanically verified, and nothing has been in a vehicle.** See
> [Smart gauge validation](../testing/SMART_GAUGE_VALIDATION.md).

> **Monitoring only.** A smart gauge controls nothing: it never touches fuel, starting,
> shutdown, timing or the transmission. If a gauge fails, the controller and its alarms carry on.
> Keep the factory and mechanical instruments. Replacing *primary* instruments
> (speedometer, tachometer, the W123 combination instrument) is an
> **experimental concept** until it is independently engineered and validated.

<p>
<img src="../../smart-gauges/artwork/generated/previews/by-theme/omobd_signature/rpm.svg" width="150" alt="RPM gauge, OMOBD Signature theme">
<img src="../../smart-gauges/artwork/generated/previews/by-theme/redline/boost.svg" width="150" alt="Boost gauge, Redline theme">
<img src="../../smart-gauges/artwork/generated/previews/by-theme/mercedes_classic/combination.svg" width="150" alt="Combination gauge, Mercedes-Benz Classic theme">
<img src="../../smart-gauges/artwork/generated/previews/by-theme/modern_digital/boost_digital.svg" width="150" alt="Digital boost gauge, Modern Digital theme">
<img src="../../smart-gauges/artwork/generated/previews/by-theme/night/clock.svg" width="150" alt="Clock, Night theme">
</p>

*Generated previews with simulated data (labelled SIM), not photos of hardware.*

## How it fits together

```mermaid
flowchart LR
  subgraph Sources["smart-gauges/ (one source of truth)"]
    M[design/master.json<br>1000-unit master design]
    G[gauges/gauges.json<br>gauge definitions]
    T[themes/*.json]
    H[hardware/displays.json]
    P[profiles/**.json<br>vehicle profiles]
    S[simulation/scenarios.json]
  end
  E[engine/gauge-engine.mjs<br>layout + checks + SVG]
  Sources --> E
  E --> D[designer/<br>browser designer]
  E --> B[tools/build-assets.mjs]
  B --> V[artwork/generated/previews<br>visual regression]
  B --> F[firmware/src/generated/gauge_assets.h<br>display lists]
  F --> FW[ESP32 gauge firmware<br>rasteriser + touch + Wi-Fi]
  C[OMOBD controller<br>GET /api/live] -- Wi-Fi --> FW
```

- **Add a display:** one entry in `hardware/displays.json`.
- **Add a vehicle:** one profile in `profiles/`.
- **Add a measurement:** one entry in `gauges/gauges.json` (telemetry key + display scale).
- **Add a look:** one file in `themes/`.
- **Change the artwork:** edit `design/master.json` (or use the designer), run
  `node smart-gauges/tools/build-assets.mjs`. Every gauge, size, theme and
  vehicle updates; CI fails if the generated files are stale.

Details: [Rendering, themes and designer](../omobd/SMART_GAUGE_RENDERING.md) ·
[Protocol](../omobd/SMART_GAUGE_PROTOCOL.md) ·
[Display hardware matrix](ROUND_TOUCH_DISPLAYS.md) ·
[Mechanical design](GAUGE_MECHANICAL_DESIGN.md) ·
[Power](GAUGE_POWER_REQUIREMENTS.md) ·
[Mercedes W123](../installation/MERCEDES_W123_GAUGES.md) ·
[Jeep YJ](../installation/WRANGLER_YJ_GAUGES.md) ·
[Validation](../testing/SMART_GAUGE_VALIDATION.md)

## Display candidates

All five boards are Waveshare round capacitive-touch ESP32 boards. Specifications
were checked against Waveshare's product and wiki pages on 2026-12-21; the full
matrix, with what is and isn't stated, is in [ROUND_TOUCH_DISPLAYS.md](ROUND_TOUCH_DISPLAYS.md).

| Board | Resolution | Panel | SoC | Intended use | Firmware |
|---|---|---|---|---|---|
| [ESP32-S3-Touch-AMOLED-1.75](https://www.waveshare.com/esp32-s3-touch-amoled-1.75.htm) | 466×466 | AMOLED | ESP32-S3 | 52 mm gauge, W123 vent, YJ auxiliary | **compile-verified** |
| [ESP32-S3-Touch-LCD-1.85C](https://www.waveshare.com/product/esp32-s3-touch-lcd-1.85c.htm) | 360×360 | TFT LCD | ESP32-S3 | small gauge alternative | proposed |
| [ESP32-S3-Touch-LCD-2.1](https://www.waveshare.com/esp32-s3-touch-lcd-2.1.htm) | 480×480 | TFT/IPS LCD | ESP32-S3 | custom housings | proposed |
| [ESP32-P4-WIFI6-Touch-LCD-3.4C](https://www.waveshare.com/esp32-p4-wifi6-touch-lcd-3.4c.htm) | 800×800 | IPS, optically bonded | ESP32-P4 + C6 | YJ speedo/tach, W123 combination/tach | proposed |
| [ESP32-P4-WIFI6-Touch-LCD-4C](https://www.waveshare.com/esp32-p4-wifi6-touch-lcd-4c.htm) | 720×720 | IPS | ESP32-P4 + C6 | W123 speedometer | proposed |

**Recommended first prototype:** the ESP32-S3-Touch-AMOLED-1.75. Its firmware
already compiles, it covers the 52 mm, vent and YJ auxiliary uses, and its
pin map and drivers come from Waveshare's own example code.

## Supported measurements

Telemetry identifiers are the `key` values in the controller's `/api/live`
(checked against `src/omobd/omobd_live.cpp` and preOBD's application presets).

| Gauge id | Telemetry | Available today | Notes |
|---|---|---|---|
| `egt` | `EGT` | ✅ with a thermocouple input | |
| `boost` / `boost_digital` | `derived.boost` | ✅ with a MAP input | calculated, labelled |
| `vacuum` | `derived.vacuum` | ✅ with a MAP input | calculated, labelled |
| `oil_pressure` | `OIL_PRESSURE` | ✅ | |
| `oil_temp` | `OIL_TEMP` | ✅ | |
| `coolant` | `COOLANT_TEMP` | ✅ | |
| `rpm` | `ENGINE_RPM` | ✅ with RPM conditioning | |
| `voltage` | `PRIMARY_BATTERY` | ✅ | |
| `trans_temp` | `TRANS_TEMP` | ✅ with a sender | |
| `fuel_pressure` | `FUEL_PRESSURE` | ✅ with a sender | |
| `iat` | `INTAKE_AIR_TEMP` | ✅ with a sender | |
| `engine_hours` | `derived.engineHours` | ✅ | calculated |
| `fuel_level` | `FUEL_LEVEL` | ⚠️ application exists; sender input and calibration not yet worked out | |
| `speed` | `VEHICLE_SPEED` | ❌ preOBD has the application but no speed base unit; the gauge shows **NO SOURCE** | needs firmware work + sensor/GPS |
| `clock` | gauge's own clock | ⚠️ set over USB; the board's RTC is not yet used | |
| `combination` | fuel + oil + coolant | as its parts | |

Not yet available (need sensors, interfaces or firmware): differential and
transfer-case temperature display (applications exist, no gauge definition
yet), ambient temperature, GPS speed/position/altitude, pitch/roll
(inclinometer), compass, acceleration, trip distance, fuel consumption,
date, maintenance reminders. The AMOLED and 2.1-inch boards carry a QMI8658
IMU, which makes an inclinometer possible later; nothing uses it yet.

Units: metric and US unit sets (°C/°F, bar/psi/kPa/inHg, km/h/mph); conversion
factors are the same as preOBD's units registry.

## Touch

Default gestures (the same handling runs in the firmware and is mirrored by the designer's buttons):

| Gesture | Action |
|---|---|
| Tap | Next measurement on this gauge |
| Double tap | Analog ↔ large digital number |
| Swipe left / right | Next / previous measurement |
| Long press | Settings (theme, units, gauge set, live/SIM, scenario, brightness, touch lock, sweep) |
| Swipe up / down | Brightness (ignored when touch lock is on) |

A single tap waits 280 ms to rule out a double tap; a touch that moves is never a tap.
The settings screen says *Configure only when parked*. Timings are in `firmware/src/gauge_core.h`
and are tested on the host; they have not been tried with gloves or on a wet screen.

## Safety behaviour

- Readings older than the profile's `staleMs` (2 s by default) are never shown as
  current: the needle rests at the stop in grey, the number shows `-`, and the gauge says **NO DATA**.
- Sensor states from the controller are shown in words: NO SIGNAL, FAULT, RANGE, OFF, NOT FITTED, NO SOURCE.
- Warning and alarm state comes **only** from the controller's rules (`severity` in `/api/live`).
  Gauges have no thresholds of their own, so they can't contradict the controller. Gauge
  definitions may carry warning arcs only with a cited, validated source; none ship.
- Simulated data is always marked **SIM**.
- Loop watchdog on; settings validated with safe defaults; reset reason reported on the USB console.

## Estimated bill of materials (prototype)

Prices are Waveshare's listed ranges on 2026-12-21 (USD, excluding shipping, variants differ);
they change. No hardware has been bought.

| Build | Parts | Board cost (listed) |
|---|---|---|
| One 52 mm-class gauge | 1 × AMOLED-1.75 | $29.99–39.99 |
| W123 three-instrument cluster (concept) | 2 × 3.4C + 1 × 4C | 3 × $66.99–76.99 (range covers both) |
| YJ five-gauge centre panel | 5 × AMOLED-1.75 | 5 × $29.99–39.99 |
| YJ seven instruments | 5 × AMOLED-1.75 + 2 × 3.4C | add 2 × $66.99–76.99 |

Plus, per installation: an automotive 12→5 V supply with protection
([power](GAUGE_POWER_REQUIREMENTS.md)), fuse, harness, and printed
housings ([mechanical](GAUGE_MECHANICAL_DESIGN.md)). The OMOBD controller itself
is listed in [hardware requirements](HARDWARE_REQUIREMENTS.md#bill-of-materials-om617-turbo-full-set).

## Known limitations

- Firmware exists only for the 1.75-inch AMOLED, and it has not run on a board.
- Firmware text uses the built-in 5×7 font scaled up, so it looks plainer than the designer's previews (geometry is identical).
- The controller's access point accepts **4 stations** by default (Arduino-ESP32 `WiFi.softAP`), so a phone plus four gauges is the current limit. See [protocol](../omobd/SMART_GAUGE_PROTOCOL.md#how-many-gauges).
- No speed source in OMOBD yet; the board RTC isn't used; no inclinometer/compass/GPS yet.
- The designer can't read a unit's live API directly: the controller sends no CORS headers. It uses simulated data.
- Physical sizes, power draw, brightness in sunlight, temperature range: all unmeasured.

## Open engineering questions

1. Do the advertised outline figures hold? Active-area, glass, PCB and assembly dimensions must be measured on real boards.
2. Will a 3.4-inch board work behind a 3-3/8 in (85.73 mm) opening? Its reported display area (87.60 mm) is already larger. See [mechanical](GAUGE_MECHANICAL_DESIGN.md#large-instruments-34-inch-vs-3-38-inch-openings).
3. Current draw per board at working brightness, and at cranking voltage, decides the supply.
4. Polling vs a broadcast stream (UDP/ESP-NOW/SSE) for five to seven gauges: measure controller CPU, heap and latency first.
5. Sunlight readability of AMOLED vs IPS with an open top; touch with gloves and water.
6. A legal, accurate speed source before any speedometer use; the factory odometer stays the mileage record.
