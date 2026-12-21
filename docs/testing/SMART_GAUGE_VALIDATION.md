# Smart gauge validation

What is verified, what isn't, and how to test. Status terms are defined in the
[display matrix](../hardware/ROUND_TOUCH_DISPLAYS.md#verification-terms) and kept independent.

## Status by area (2026-12-21)

| Area | Status |
|---|---|
| Master design, engine, themes, profiles, gauge definitions | Software prototype; automated tests pass |
| All five target resolutions (360, 466, 480, 720, 800) | Rendered and checked automatically; not seen on a real panel |
| Browser designer | Works in desktop Chrome on simulated data (checked 2026-12-21); other browsers untested |
| ESP32-S3 AMOLED-1.75 firmware | **Compilation verified** (`esp32s3_amoled_175`: RAM 15.1 %, flash 24.1 % of 6.25 MB app partition); host tests pass; **never run on a board** |
| 1.85C, 2.1, 3.4C, 4C firmware | Proposed; no firmware |
| Live `/api/live` integration | Parser tested against the documented format and JS parity vectors; never connected to a real controller |
| Mechanical fit, power, environment | Not started (needs hardware) |
| Vehicle | Not started |

## Automated tests

Run from the repository root:

```bash
node smart-gauges/tools/build-assets.mjs --check   # validates every source; fails if generated files are stale
node --test smart-gauges/tests/*.test.mjs          # engine: 19 tests
cd smart-gauges/firmware && pio test -e native     # firmware core: 15 tests
cd smart-gauges/firmware && pio run -e esp32s3_amoled_175
```

All four run in CI (`.github/workflows/omobd-ci.yml`, job `smart-gauges`).

| Brief requirement | Covered by |
|---|---|
| Same master artwork at every resolution; proportional geometry | `geometry is proportional…` (needle length, pivot, tick angles at all five sizes) |
| Needle alignment | `needle angle maps…`; firmware `test_needle_parity_with_js` (polygon points within 0.01 px) |
| Numeral placement, warning arcs, readable text, circular clipping | `checkLayout` over 1,190 layouts (clipping, overlap, minimum mm, needle length); zone-source policy test |
| Touch regions accessible | `menu touch targets…` (≥ 9 mm on every display) |
| Day and night themes | `themes are interchangeable…`; contrast checks in validation |
| Visual regression previews | `artwork/generated/previews/` regenerated and compared in CI |
| Minimum, maximum, negative, out-of-range values | angle mapping tests (pegging, negative minimum) |
| Decimal precision, unit conversion | formatting tests; conversion vs preOBD registry; firmware parse parity |
| Invalid telemetry, disconnected sensors, missing fields | `live state…`; firmware `test_parse_rejects_garbage`, `…missing_and_null_fields` |
| Warning and critical conditions | `warnings come from controller severity…`; firmware `test_warning_text` |
| Stale data, network interruption | `stale data is never drawn…`; firmware `test_link_staleness` (incl. `millis()` wrap); link-loss scenario |
| Gestures without conflicts | firmware `test_gestures` (tap vs double tap vs long press vs swipe vs short drag) |
| Firmware compiles; memory | `pio run -e esp32s3_amoled_175` in CI |
| Rasteriser | coverage/anti-aliasing, off-surface clipping, every face renders |

**Not covered yet:** peak-value tracking (not implemented), configuration
persistence and startup behaviour on a device, display rotation, touch
coordinates on the real panel, rendering performance, multi-display load.

## Simulation

`smart-gauges/simulation/scenarios.json`, used identically by the designer,
the tests and the firmware's SIM mode (long press → SOURCE → SIMULATED, or
`sim on` over USB). Simulated data is always marked **SIM**.

| Scenario | Exercises |
|---|---|
| Start, warm-up, drive, boost | Cranking dip, idle, warm-up, acceleration, boost, EGT, charging |
| Sensor faults and recovery | Oil-pressure fault, EGT no reading, coolant out of range |
| Controller warning and alarm states | Severity 2 then 3 from the controller |
| Controller link loss and reconnect | 8 s without data → NO DATA, then recovery |

Values are illustrative only: they are not specifications or thresholds for
any engine. Scenarios are deterministic (same time → same values) so
previews and screenshots can be compared.

## Physical tests still to do

Record each in the [hardware validation log](HARDWARE_VALIDATION_STATUS.md#test-log).

### Bench (AMOLED-1.75 first)

1. Flash `esp32s3_amoled_175`; confirm the start screen, `status` on USB, display orientation and colours.
2. Touch: coordinates match the image (mirroring set as in Waveshare's example); tap, double tap, long press, swipes.
3. SIM mode: all four scenarios; NO DATA during link loss.
4. Live: join a bench OMOBD controller (`wifi`, `host`), compare every value with the dashboard, unplug a sensor, restart the controller, walk out of range.
5. Frame rate and CPU with needle motion; PSRAM/heap over 24 h.
6. Brightness range; burn-in shift visible?; power draw ([power](../hardware/GAUGE_POWER_REQUIREMENTS.md#current-estimate)).
7. Multiple gauges: 1, 3, 4 (current AP limit) with load metrics from the [protocol page](../omobd/SMART_GAUGE_PROTOCOL.md#load-to-measure-before-going-past-four).

### Mechanical

Board dimensions, screen and connector clearance, mounting tolerances,
housing depth, touch after assembly and through any cover
([measurements list](../hardware/GAUGE_MECHANICAL_DESIGN.md#measurements-still-needed)).

### Environmental and vehicle

Cranking and transients, heat in sun, sunlight readability, vibration,
moisture, gloves and wet touch, long-duration operation; then
[vehicle testing](VEHICLE_TESTING.md), starting with one auxiliary gauge.
