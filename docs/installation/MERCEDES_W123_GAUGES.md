# Mercedes-Benz W123 smart gauges

Smart-gauge builds for the W123 (300D, OM617 naturally aspirated and turbo).
Shared material lives in [Smart Gauges](../hardware/SMART_GAUGES.md); this
page covers only what is W123-specific. Wire the OMOBD controller first:
[OM617 installation](OM617_INSTALLATION.md).

> **Status: proposed / experimental concept.** No W123 smart gauge has been
> built. Sizes below are owner reports, not measurements by the project.
> Keep the factory instruments, warning lamps and odometer.

## Instrument cluster dimensions (owner-reported, unverified)

| Instrument | Face diameter | Proposed display |
|---|---:|---|
| Combination gauge (left) | 90 mm | 3.4-inch (P4 3.4C) |
| Speedometer (centre) | 114 mm | 4.0-inch (P4 4C) |
| Tachometer / clock (right) | 90 mm | 3.4-inch (P4 3.4C) |

The outer instruments are reported to have about **87 mm of visible dial**.
Reference: PeachParts thread *123W gauge sizes*
(<https://www.peachparts.com/shopforum/diesel-discussion/348497-123w-gauge-sizes.html>).
The project could not re-read the thread (the site blocks automated
access), so these figures are carried over from the project brief as
owner-reported. Measure your cluster before designing anything.

Note the 3.4C's display area is reported as 87.60 mm *(page summary)*: about
the same as the reported visible dial, so the outer ring of the image may
sit under the cluster's bezel. Set `safeRadius` for that display once
measured ([rendering](../omobd/SMART_GAUGE_RENDERING.md#fitting-a-display)).

## Left combination instrument (concept)

The `combination` gauge reproduces the classic three-in-one arrangement: fuel
level across the top, oil pressure and coolant in two small dials below, all
from the same master design. Fuel level needs a sender input and calibration
that OMOBD doesn't have yet; until then that part shows **NOT FITTED**.
Keep the factory warning lamps that live in this instrument.

## Centre speedometer (concept)

Not usable yet: OMOBD has no verified speed source, so the speed gauge
shows **NO SOURCE**. A future source could be a vehicle-speed sensor input
(preOBD has a hall-effect speed driver and a `VEHICLE_SPEED` application,
but no speed base unit) or GPS. **The factory odometer remains the legal
mileage record**; any trip or odometer display on a smart gauge is
informational and must say where its distance comes from.

## Right tachometer / clock (concept)

RPM from the controller's `ENGINE_RPM` (see [RPM calibration](../calibration/RPM_CALIBRATION.md)),
analog clock, engine hours. Diesel display range 0–5000 r/min (the dashboard's
existing scale; a display range, not a limit).

## Air-vent gauge (most practical first build)

A long-standing W123 practice is mounting a gauge in a round dash air vent:
remove the rotating vent ball and keep the original outer ring. See the
PeachParts thread *boost gauge problems*
(<https://www.peachparts.com/shopforum/diesel-discussion/195425-boost-gauge-problems.html>,
which the project also could not re-read).

A smart-gauge version uses the **ESP32-S3-Touch-AMOLED-1.75**:

- Reversible: no cuts to the dash; the ball can go back.
- Snap-in or ring-retained adapter, optionally angled toward the driver.
- Keep some airflow, and isolate the electronics from the duct: vent air carries moisture (condensation on cold starts) and, on the heater side, heat.
- Cable routed behind the dash to the gauge supply ([power](../hardware/GAUGE_POWER_REQUIREMENTS.md)).
- Heat-resistant material ([materials](../hardware/GAUGE_MECHANICAL_DESIGN.md#materials)).

Needed measurements: vent inner diameter, depth, how the ring is retained,
duct temperature. See [mechanical design](../hardware/GAUGE_MECHANICAL_DESIGN.md#mercedes-benz-w123-parts).

## Profiles

In `smart-gauges/profiles/mercedes/`, each extending `mercedes_w123`
(Mercedes-Benz Classic theme, metric units), which extends `universal`:

| Profile | Gauges |
|---|---|
| `mercedes_w123` | base (theme, units) |
| `mercedes_w123_300d` | vent gauge for the naturally aspirated OM617: vacuum, EGT, oil, coolant, volts, clock |
| `mercedes_w123_300d_turbo` | vent gauge for the turbo: boost, EGT, oil, coolant, volts, clock |
| `mercedes_w123_vent` | vent gauge: boost, EGT, oil temperature, volts |
| `mercedes_w123_combination` | left instrument concept (3.4C) |
| `mercedes_w123_speedometer` | centre instrument concept (4C) |
| `mercedes_w123_tachometer` | right instrument concept (3.4C) |

Any theme works with any profile: a W123 owner can pick the Jeep YJ
Classic look, and the other way round.
