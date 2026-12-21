# Jeep Wrangler YJ smart gauges

Smart-gauge builds for a Jeep Wrangler YJ with an OM617 conversion. Shared
material lives in [Smart Gauges](../hardware/SMART_GAUGES.md); conversion
wiring for the controller is in [OM617 in a Jeep](OM617_JEEP_CONVERSION.md).

> **Status: proposed.** Nothing has been fitted. Mounting sizes are
> aftermarket references, not measurements of a vehicle.

## Example build: YJ with OM617 turbo

- Jeep Wrangler YJ
- Mercedes-Benz OM617 turbo-diesel conversion, AX5 manual transmission
- Existing black-and-red aftermarket instruments

Profile `jeep_yj_om617_turbo` uses the **Redline** theme (black dial, white
numerals, red accents: original artwork chosen to sit beside the existing
gauges; no third-party logos) and US units. Before any fitting, record the
existing instrument models, their openings, depth behind the panel and
retaining hardware.

**First gauge:** the leftmost position of the factory centre gauge cluster.
In that cluster (left to right: blank, fuel, coolant, oil pressure, voltmeter)
the leftmost hole is closed by a round blanking plug. The smart gauge goes there as slot
`OMOBD-G01` of `jeep_yj_om617_turbo`. It starts on boost and taps through EGT,
oil pressure, coolant and voltage. Boost and EGT come first because the
factory gauges beside it already show fuel, coolant, oil and volts. The
start page can be changed in the profile or on the gauge (long press).

Points to work out for that position:

- **The cluster has one clear lens across all five positions.** Capacitive
  touch won't work through it (and the air gap would add glare). Options:
  an opening in the lens for the smart gauge (needs a spare lens),
  or a display-only gauge with no touch, set up over USB. Decide before designing the housing.
- Hole diameter, depth behind the plug, how the plug is retained, and
  clearance to the neighbouring fuel gauge: all to be measured.
- Cable route out of the cluster housing to the gauge supply, kept clear of the cluster's printed circuit.
- The factory gauges stay as they are.

## Mounting references (unverified)

| Instrument | Nominal mounting size | Display candidate |
|---|---:|---|
| Auxiliary gauges | 52 mm / 2-1/16 in | AMOLED-1.75 |
| Speedometer | 85.73 mm / 3-3/8 in | P4 3.4C |
| Tachometer | 85.73 mm / 3-3/8 in | P4 3.4C |

**The 3.4-inch board does not fit a 3-3/8 in hole from the front**: its
reported display area (87.60 mm) is already wider than the hole, and its
board much wider. Options (overlapping bezel, rear mount, replacement
panel) are in [mechanical design](../hardware/GAUGE_MECHANICAL_DESIGN.md#large-instruments-34-inch-vs-3-38-inch-openings).

## Universal 52 mm auxiliary gauge

The first build to attempt: one AMOLED-1.75 in a 52 mm housing. Clearance on
the brief's (unverified) figures is about 1.5 mm per side; see the
[52 mm check](../hardware/GAUGE_MECHANICAL_DESIGN.md#52-mm-clearance-check-unverified-inputs).
Design points: wall thickness, threaded ring or U-bracket, anti-rotation,
USB-C access, interchangeable bezels, serviceability, splash protection.

## Five-gauge centre panel

Profile `jeep_yj_center_panel` (and the first five slots of
`jeep_yj_om617_turbo`). Each position starts on one measurement and cycles
to others with a tap; any position can show any measurement.

| Slot | Starts on | Also |
|---|---|---|
| OMOBD-G01 | Fuel level | clock |
| OMOBD-G02 | Oil pressure | oil temperature |
| OMOBD-G03 | Coolant temperature | transmission temperature |
| OMOBD-G04 | Charging voltage | engine hours |
| OMOBD-G05 | Boost | EGT, vacuum |

Other measurements a position can show: EGT, oil temperature, vacuum,
transmission temperature, clock. Inclinometer, compass and GPS are not
implemented yet (the AMOLED board has an IMU; GPS needs a receiver).

## Main cluster (concept)

`jeep_yj_speedometer` (G06) and `jeep_yj_tachometer` (G07): analog-style
speedometer and tachometer, plus engine hours. The speedometer needs a
verified speed source and stays an experimental concept, like any primary
instrument replacement. Installations can be anything from one gauge to all
seven displays.

## Off-road environment

Open-top use is the hard case. Each of these is an open validation item, not
a solved problem:

| Exposure | Concern | Plan |
|---|---|---|
| Direct sun | Readability, heat, UV | Off-Road theme (maximum contrast, large type); measure readability; UV-stable housing (ASA) |
| Dust | Ingress at bezel and USB | Gasketed front, capped USB |
| Rain, splash | Water on electronics; touch misfires | Gaskets, drain/vent path; test touch with water on the glass |
| Vibration, shock | Connectors, board cracking | Strain relief, locking connectors, soft mounting |
| Humidity | Condensation inside the housing | Vent membrane; avoid sealing in moist air |
| Gloves | Capacitive touch may not register | Off-Road theme's large targets; test gloves |
| Corrosion | Connectors | Sealed automotive connectors |

## Profiles

In `smart-gauges/profiles/jeep-yj/`, each extending `jeep_yj` (Jeep YJ Classic
theme, °F, psi, mph), which extends `universal`:

| Profile | Slots |
|---|---|
| `jeep_yj` | base |
| `jeep_yj_om617_turbo` | G01–G07, Redline theme |
| `jeep_yj_auxiliary` | G01: one 52 mm gauge |
| `jeep_yj_center_panel` | G01–G05 |
| `jeep_yj_speedometer` | G06 |
| `jeep_yj_tachometer` | G07 |
