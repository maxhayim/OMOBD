# Round touch displays: compatibility matrix

Candidate boards for [Smart Gauges](SMART_GAUGES.md). Everything below was
read from the manufacturer's pages on **2026-12-21**. "Not stated" means the
pages don't say. Entries marked *(summary)* came from a page section that
could only be read as a summary, so check them against the live page before
relying on them. Machine-readable copy: `smart-gauges/hardware/displays.json`.

**Never take the advertised size as the physical assembly.** The advertised
diagonal of a round panel is a nominal figure; the active area, glass, PCB
and anything behind them (connectors, battery header, USB) set what fits.
None of those has been measured by the project yet.

## Verification terms

Used across the smart-gauge docs, and kept independent: a board can have
verified specifications and still be untested for fit.

| Term | Meaning |
|---|---|
| Proposed | Named as a candidate |
| Under investigation | Being researched |
| Manufacturer specifications verified | Checked against the maker's pages (not measured) |
| Software prototype | Our software targets it |
| Compilation verified | Our firmware builds for it |
| Mechanical fit verified | Measured and test-fitted |
| Bench tested | Run on the bench with our firmware |
| Vehicle tested | Run in a vehicle |
| Production candidate | All of the above, plus environmental validation |

## Matrix

| | AMOLED-1.75 | LCD-1.85C | LCD-2.1 | P4 3.4C | P4 4C |
|---|---|---|---|---|---|
| **Status** | Manufacturer specs verified · Compilation verified | Manufacturer specs verified | Manufacturer specs verified | Manufacturer specs verified | Manufacturer specs verified (own product page unreadable) |
| Advertised size | 1.75 in | 1.85 in | 2.1 in | 3.4 in | 4.0 in |
| Resolution | 466×466 | 360×360 | 480×480 | 800×800 | 720×720 |
| Panel | AMOLED, 16.7M colours | round TFT, 262K (IPS not stated) | round, 262K; "IPS" in product title, "TFT" in wiki | IPS, optically bonded toughened glass | IPS round |
| Active display diameter | not stated | not stated | not stated | 87.60 mm display area *(summary)* | 101.52 mm display area *(summary)* |
| Glass diameter | not stated | not stated | not stated | not stated | not stated |
| PCB diameter | not stated (brief: ~46 mm, unverified) | not stated | not stated | not stated | not stated |
| Maximum outline | not stated (brief: ~48.96 mm front, unverified) | wiki: "58.0 (R) × 17.0 (H) mm" and "58.0 (R) × 51.1 (H) mm", unlabelled | wiki: "75.00±0.1 (R) mm", unlabelled | 115.00 × 115.00 mm *(summary)* | 126.00 × 126.00 mm *(summary)* |
| Thickness | not stated (brief: ~10.40 mm, unverified) | see outline | not stated | not stated | not stated |
| Connector clearance | not stated (USB-C, MX1.25 battery and speaker headers) | not stated (USB-C, MX1.25 battery) | not stated (2× USB-C, 12-pin header, battery) | not stated (USB-C, USB-A OTG, 40-pin header, speaker) | not stated |
| Required mounting opening | to be measured | to be measured | to be measured | to be measured | to be measured |
| Touch controller | CST9217, I2C 0x5A (one wiki section says FT3168; Waveshare's code uses CST9217) | CST816 (I2C) | CST820 (I2C), no multi-touch | GT9271, up to 10 points *(summary / image text)* | GT9271, up to 10 points (from the 3.4C page) |
| Display controller | CO5300, QSPI | ST77916, QSPI | ST7701, RGB | MIPI-DSI 2-lane, driver IC not stated | MIPI-DSI 2-lane, driver IC not stated |
| Processor | ESP32-S3R8, 240 MHz dual LX7 | ESP32-S3R8 | ESP32-S3R8 | ESP32-P4NRW32 (360 MHz dual RISC-V + LP core) + ESP32-C6-MINI-1 | ESP32-P4NRW32 + ESP32-C6-MINI-1 |
| Memory | 16 MB flash, 8 MB PSRAM | 16 MB flash, 8 MB PSRAM | 16 MB flash, 8 MB PSRAM | 32 MB flash, 32 MB PSRAM | 32 MB flash, 32 MB PSRAM |
| Wireless | Wi-Fi 2.4 GHz b/g/n (one section says ax), BLE 5 | Wi-Fi b/g/n, BLE 5 | Wi-Fi b/g/n, BLE 5 | Wi-Fi 6 + BLE 5 via C6 | Wi-Fi 6 + BLE 5 via C6 |
| Brightness | 700 cd/m² *(summary)* | not stated | not stated | 300 cd/m² *(summary)* | 350 cd/m² *(summary)* |
| Operating temperature | not stated | not stated | not stated | 0–60 °C *(summary, not model-specific)* | 0–60 °C *(same)* |
| Power | USB-C; Li-ion header; AXP2101 PMIC; draw not stated | USB-C; Li-ion header; draw not stated | USB-C; 5 V on header; Li-ion header; LDO 800 mA max; draw not stated | USB-C; draw not stated | USB-C; draw not stated |
| Other parts | QMI8658 IMU, PCF85063 RTC, ES8311 codec, mics, TF slot | PCF85063 RTC, audio, mic, TF slot | QMI8658 IMU, PCF85063 RTC, buzzer, TF slot | ES8311 codec, mics, TF slot, RTC battery holder | ES8311 codec, mic, amplifier, TF slot |
| Software (maker) | Arduino-ESP32 3.x (wiki 3.1.0; repo CI 3.3.10), ESP-IDF, LVGL 8.4 | Arduino ≥ 3.0.2, IDF ≥ 5.3.1, LVGL 8.3.10 | Arduino ≥ 3.0.0, IDF ≥ 5.3.1, LVGL 8.3.10 | IDF ≥ 5.3.1, Arduino ≥ 3.2.0, LVGL 9.3, GFX 1.6.0 | same as 3.4C |
| Listed price (USD, 2026-12-21) | $29.99–39.99 (variants) | $31.99–35.99 (variants) | $32.99 | $66.99–76.99 (range covers 3.4C and 4C) | see 3.4C |
| OMOBD firmware target | `esp32s3_amoled_175` (builds) | `esp32s3_touch_185` (planned) | `esp32s3_touch_210` (planned) | `esp32p4_touch_340` (planned) | `esp32p4_touch_400` (planned) |
| Rendering targets (designer, previews) | ✅ | ✅ | ✅ | ✅ | ✅ |

Sources: product pages and wikis linked from [SMART_GAUGES.md](SMART_GAUGES.md#display-candidates);
AMOLED-1.75 pins and drivers from Waveshare's example repository
(`github.com/waveshareteam/ESP32-S3-Touch-AMOLED-1.75`, Apache-2.0). Stock levels are not shown on any page.

### Contradictions found on the maker's pages

1. AMOLED-1.75 touch chip: CST9217 (hardware list, code) vs FT3168 (one wiki section).
2. AMOLED-1.75 Wi-Fi: 802.11 b/g/n vs ax/b/g/n on different sections.
3. LCD-2.1: IPS (product title) vs TFT (wiki table). LCD-1.85C: TFT, IPS not stated.
4. The 4C product page could not be read (503, then 404); its data comes from its wiki and the 3.4C page's 4C option.
5. AMOLED-1.75 setup: wiki says Arduino-ESP32 3.1.0, the example repository's CI uses 3.3.10.

## Firmware platform notes

- The ESP32-S3 boards need **Arduino-ESP32 3.x** (ESP-IDF 5) for the maker's
  display drivers. The OMOBD controller firmware stays on its pinned 2.x
  platform; the gauge firmware is a separate PlatformIO project
  (`smart-gauges/firmware`, `espressif32@8.0.0`), so the two never share a toolchain.
- The P4 boards use MIPI-DSI and an ESP32-C6 for Wi-Fi over SDIO
  (ESP-Hosted). A P4 target needs its own display/touch driver work and a
  check that the rasteriser keeps up at 800×800; not started.

## Other sizes still to research

Not yet researched: round capacitive-touch boards around **2.0, 3.375, 3.5,
4.3 and 4.5 inches**. Criteria: integrated ESP32, open software support,
LVGL compatibility, published mechanical drawings, availability, brightness,
temperature range, power, bezel width. No candidates are listed until their
specifications have been checked on the manufacturer's pages.
