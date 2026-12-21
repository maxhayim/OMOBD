# Smart gauge power requirements

How to power one to seven round displays from a vehicle's 12 V system.
**Consumer ESP32 development boards are not automotive-qualified.** They
expect a clean 5 V on USB-C; everything between the vehicle and that 5 V
is our job. Nothing below has been measured yet.

## Architecture

```mermaid
flowchart LR
  BAT[12 V ignition-switched feed] --> F[Fuse] --> RP[Reverse-polarity protection]
  RP --> TVS[TVS / load-dump suppression] --> FLT[LC filter]
  FLT --> BUCK[Automotive-rated 12→5 V buck<br>wide input, survives cranking dip]
  BUCK --> D1[Gauge G01]
  BUCK --> D2[Gauge G02]
  BUCK --> Dn[... G07]
  CTRL[OMOBD controller] -. own supply .-> CTRL
```

- **Separate from the controller's supply**, so a failed or shorted gauge harness can't take the monitoring controller down (the [hardware requirements](HARDWARE_REQUIREMENTS.md#power) cover the controller).
- **Ignition-switched** feed for gauges. Constant power isn't needed: settings are in flash, and the clock is re-set (RTC use is pending). Sleep current is therefore zero when off.
- **Protection** (same reasoning as the controller): fuse at the feed, reverse-polarity protection (ideal-diode or P-FET), TVS rated for the vehicle's load-dump spec, an input filter against alternator ripple and injector-pump/glow-plug noise.
- **Cranking:** the buck must keep 5 V through the cranking dip, or the gauges will brown out and restart. That's acceptable, because they recover on their own (settings in flash, watchdog, reconnect), but avoid it if the supply allows. Diesel glow and cranking dips are deep; check the module's minimum input voltage.
- **Grounding:** one ground point for the gauge supply, near the controller's ground point; no ground loops through screen harnesses.
- **Distribution:** a small fused distribution block; one cable per gauge with a serviceable connector; 5 V drop along each run checked under load.
- **Heat:** AMOLED and LCD draw rises with brightness; housings behind a sunny dash get hot. Check board temperature during the bench endurance test.

## Current estimate

Waveshare does not state current draw for any of the five boards. Until it is
measured, the table holds the **method**, not numbers. The only figure on any
page is an LDO limit (800 mA max on the 2.1-inch board), which is a
component rating, not a consumption figure.

Measure on the bench with a USB power meter at 5 V, per board:

| State | AMOLED-1.75 | LCD-1.85C | LCD-2.1 | P4 3.4C | P4 4C |
|---|---|---|---|---|---|
| Boot peak | — | — | — | — | — |
| Wi-Fi connected, full brightness, typical gauge | — | — | — | — | — |
| Same, 25 % brightness (night) | — | — | — | — | — |
| Wi-Fi transmit peak | — | — | — | — | — |

Then for each configuration, total = Σ(typical) with the supply sized for
Σ(peak) plus margin, converted to 12 V through the buck's efficiency:

| Configuration | Boards | 5 V total | 12 V total |
|---|---|---|---|
| One auxiliary gauge | 1 × AMOLED-1.75 | measure | measure ÷ efficiency |
| Mercedes three-instrument cluster | 2 × 3.4C + 1 × 4C | measure | |
| Jeep five-gauge centre panel | 5 × AMOLED-1.75 | measure | |
| Jeep seven instruments | 5 × AMOLED-1.75 + 2 × 3.4C | measure | |

Until then, a bench supply for the full Jeep set should be generously sized,
and the in-vehicle supply chosen only after measurement.

## Validation still needed

Cranking-dip test, load-dump/transient test (or a module rated for it),
noise test with the engine running, thermal test in a housing in sun,
brownout/restart behaviour, and a long run with all displays.
