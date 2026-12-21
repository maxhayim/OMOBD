# OMOBD roadmap

## Milestone 1 — OM617 foundation (this release, 2026-11-13)

- [x] Fork of preOBD with history, upstream remote, licence and attribution preserved
- [x] ESP32-S3 OMOBD build (`esp32s3_omobd`), platform pinned; IDF 5 watchdog fix
- [x] Wi-Fi web dashboard: live gauges, editable multi-page layouts, history, alarms, sensor status, logging control, backups
- [x] Calculated boost/vacuum with configurable atmospheric reference; engine hours; oil-vs-RPM advisory
- [x] `VACUUM` and `ENGINE_BAY_TEMP` applications (PIDs 0xB8/0xB9)
- [x] OM617 profile (NA + turbo) with importable ESP32-S3 configs; planned profiles OM615/616/601–606
- [x] Profile validator; host tests for every OMOBD module; profile import through preOBD's importer
- [x] Installation (factory + Jeep), hardware, calibration, testing and history docs
- [x] EDMS-II history from the full PeachParts thread ([history](docs/history/EDMS-II.md); [open items](docs/history/EDMS-II.md#8-still-open))

## Milestone 2 — hardware validation

- [ ] Bench test on ESP32-S3-DevKitC-1 (Wi-Fi + BLE coexistence, fault behaviour, 24 h endurance)
- [ ] First OM617 installation; calibration log; first `testedOn` records
- [ ] Phone/tablet browser matrix (iOS Safari, Android Chrome, desktop)
- [ ] Build and run on Arduino-ESP32 3.x (IDF 5 watchdog path)
- [ ] Confirm/fix ESP32-S3 I2C default pins for BME280; report upstream
- [ ] Offer the IDF 5 watchdog fix to preOBD

## Milestone 3 — sensors and data

- [ ] DS18B20 (1-Wire) temperature driver, non-blocking conversion, upstream-compatible (EDMS-II's main temperature sensor)
- [ ] 15–115 kPa absolute sensor in the library for vacuum resolution
- [ ] Optional: fuel supply + return flow measurement → consumption **estimate**, labelled as such
- [ ] Device-side long-term statistics (max EGT, max boost per drive)
- [ ] CSV download of history from the dashboard

## Milestone 4 — more engines

- [ ] Sourced identification data for OM615/616/601–606 (`verified: true` with sources)
- [ ] Configs for the next engine (likely OM602/OM603 turbo) and guidance for electronically assisted variants
- [ ] Profile-driven warning thresholds where owners contribute validated, sourced figures

## Smart Gauges (alongside milestones 2–4; status 2026-12-21)

Round touchscreen gauges from one master design ([overview](docs/hardware/SMART_GAUGES.md)).
Controller work above keeps priority; gauge phases that need hardware wait for it.

**Phase 1: research and documentation**
- [x] Repository inspection; integration points (`/api/live` keys, units, AP limits)
- [x] Manufacturer specifications checked for five Waveshare boards ([matrix](docs/hardware/ROUND_TOUCH_DISPLAYS.md))
- [x] W123 and YJ documentation, mechanical and power strategy
- [ ] Research 2.0 / 3.375 / 3.5 / 4.3 / 4.5-inch round boards
- [ ] Measure boards and vehicles ([list](docs/hardware/GAUGE_MECHANICAL_DESIGN.md#measurements-still-needed))

**Phase 2: universal artwork**
- [x] Master design, engine, responsive scaling, gauge definitions, themes, multi-resolution previews

**Phase 3: browser designer**
- [x] Editor, simulated telemetry, multi-resolution and dashboard previews, theme editing

**Phase 4: universal 52 mm prototype (AMOLED-1.75)**
- [x] Firmware: touch, simulated gauges, local settings (compile-verified)
- [ ] Bench test on the board ([validation](docs/testing/SMART_GAUGE_VALIDATION.md#bench-amoled-175-first))
- [ ] Use the board RTC for the clock; peak-value tracking; automatic dimming
- [ ] First housing from measured dimensions

**Phase 5: OMOBD integration**
- [x] `/api/live` client with staleness, health and controller severity (host-tested)
- [ ] Live test against a controller; Wi-Fi set-up without USB

**Phase 6: vehicle integration**
- [ ] W123 air-vent gauge; YJ auxiliary gauges; universal mounting hardware

**Phase 7: multi-display**
- [ ] Measure controller load with 1/3/4 gauges; raise the AP station limit if safe
- [ ] Broadcast or stream transport if polling costs too much ([protocol](docs/omobd/SMART_GAUGE_PROTOCOL.md#later-phases-evaluated-not-implemented))
- [ ] Smart Gauges page in the dashboard (discovery, assignment, backups)

**Phase 8: large instruments**
- [ ] ESP32-P4 3.4" and 4" firmware (MIPI-DSI, GT9271, ESP-Hosted Wi-Fi)
- [ ] Combination, tachometer and speedometer (needs a verified speed source)

**Phase 9: environmental validation**
- [ ] Cranking/transients, heat, sunlight, vibration, moisture, long runs, vehicle tests

## Ideas (not committed)

- Dashboard layouts stored on the unit (shared between devices)
- Reference PCB / shield with the documented conditioning circuits (subject to licence: non-commercial)
- mDNS name (`omobd.local`) where clients support it
