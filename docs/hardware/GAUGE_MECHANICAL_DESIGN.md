# Smart gauge mechanical design

Strategy and requirements for housings and adapters. **Nothing here is a
production dimension.** No board has been measured or test-fitted, and no
CAD model is published yet: models will follow measurements, not the other
way round.

## Approach

- **Parametric sources first** (OpenSCAD or FreeCAD), with STEP for exchange
  and STL/3MF exports next to the source. Every dimension that comes from a
  measurement will cite who measured it, on what, and with what tool.
- **One housing family per size class**, shared by both vehicles: 52 mm
  auxiliary, 3-3/8 in instrument, large round instrument. Vehicle parts
  (W123 vent adapter, YJ panel) hold a standard housing rather than
  re-modelling the board mount.
- **Reversible installs.** No cutting of original Mercedes trim; YJ panels are replacement parts.
- **Serviceable.** Screen replaceable without cutting the harness; USB-C reachable for flashing.

## Universal housings

| Part | Requirements to design for |
|---|---|
| 52 mm auxiliary housing | Fits a standard 52 mm (2-1/16 in) gauge hole and pod; retained by threaded ring or U-bracket; anti-rotation key; rear cover with strain relief; USB-C access |
| 3-3/8 in instrument housing | See the opening problem below |
| Large round housing | For the 3.4C / 4C boards: PCB support, rear cover, harness exit |
| Interchangeable bezels | Front rings in several finishes, held by the retaining ring |
| PCB support | Holds the board by its outline, not the glass; no load on the display |
| Rear cover | Closes the back, gland or grommet for the cable, vent path for condensation |

### 52 mm clearance check (unverified inputs)

| Item | Value | Source |
|---|---|---|
| Nominal opening | 52.00 mm | aftermarket gauge standard (2-1/16 in = 52.39 mm; the "52 mm" class varies by maker) |
| AMOLED-1.75 front assembly | 48.96 mm | **project brief; not on Waveshare's pages; unmeasured** |
| AMOLED-1.75 PCB | 46 mm | **project brief; unmeasured** |
| Radial clearance (52.00 − 48.96) / 2 | 1.52 mm | arithmetic on the figures above |

1.52 mm per side leaves room for a thin housing wall only if the brief's
figures hold. With a 2-1/16 in (52.39 mm) hole it is 1.71 mm. Before any
design: measure the front assembly and PCB diameter, thickness to the back
of the tallest component, and where the USB-C and battery connectors sit.

### Large instruments: 3.4-inch vs 3-3/8-inch openings

The 3.4C's display area is reported as **87.60 mm** *(page summary)*,
and its board outline as **115 × 115 mm** *(summary)*. A 3-3/8 in opening is
**85.73 mm**. So the display is wider than the hole, and the board is far
wider. A standard 3-3/8 in hole can't take it from the front. Options to
investigate:

1. **Overlapping bezel:** board behind the panel, a front bezel larger than the hole covering the panel's edge. The visible dial is then limited to about the hole size (≈85 mm), so the outer ring of the 800×800 image would be hidden. The master design's `safeRadius` per display handles this: set it so nothing important is drawn under the bezel.
2. **Rear-mounted assembly** with an enlarged hole (permanent change to the panel).
3. **Replacement dash panel** (YJ): a new printed or machined panel sized for the boards.

None is chosen; each needs the real board.

## Mercedes-Benz W123 parts

| Part | Notes |
|---|---|
| Round air-vent adapter | Remove the vent ball, keep the original outer ring, snap a housing in. Needs: vent inner diameter and depth, ring retention, duct behind. Must be reversible; must not block the duct entirely (airflow and condensation); heat-resistant material. Waveshare AMOLED-1.75 is the candidate. |
| Combination / tachometer / speedometer adapters | Experimental concept. Must keep the factory warning lamps and odometer. Sizes in [W123 gauges](../installation/MERCEDES_W123_GAUGES.md) are owner-reported and unverified. |

## Jeep YJ parts

| Part | Notes |
|---|---|
| Five-gauge centre panel | Replacement panel holding five 52 mm-class housings. Measure the existing panel and depth behind it. |
| Individual auxiliary adapters | 52 mm housing into existing pods |
| Speedometer / tachometer adapters | See the 3-3/8 in problem above |
| Factory-style bezels | Original artwork only |
| Weather resistance | Open-top use: see below |

## Materials

| Material | Use | Watch for |
|---|---|---|
| ASA | Default for dash parts | UV stable; warps less than ABS outdoors |
| ABS | Interior parts out of sun | UV yellowing/embrittlement |
| PETG | Only where heat is moderate | Softens around 70–80 °C; a closed car's dash in sun can get hotter |
| Polycarbonate (or PC blends) | Bezels, heat-exposed parts | Needs an enclosure to print |
| Higher-temperature engineering plastics | Vent adapters near heater ducts | Check the duct temperature first |

Also: thermal expansion between plastic and glass (don't clamp the glass),
gaskets for splash, a condensation path (vent ducts carry moist air), screen
protection, and whether **capacitive touch still works through any extra cover
glass or film**. Test that before choosing a cover.

## Measurements still needed

| Measurement | On | Why |
|---|---|---|
| Active area, glass, PCB, max outline, thickness, connector positions | each board | everything |
| 52 mm pod/panel holes and depth | the YJ's centre cluster, panel and pods | auxiliary housing |
| Existing aftermarket instrument models, openings, depth, retaining hardware | the YJ | YJ speedo/tach |
| Vent inner diameter, depth, ring retention, duct temperature | W123 vent | vent adapter |
| Cluster face diameters, visible dial, depth | W123 cluster | combination/tach/speedo concept |
| Touch through candidate cover materials | AMOLED-1.75 | weather protection |
