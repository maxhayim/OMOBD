// Types shared by the generated display lists (src/generated/gauge_assets.h)
// and the firmware. Coordinates are 1/4 px fixed point, angles 1/10 degree
// (0 = 3 o'clock, clockwise), colours RGB565.
#pragma once
#include <stdint.h>

namespace sg {

enum PrimType : uint8_t { P_CIRCLE = 0, P_RING = 1, P_ARC = 2, P_LINE = 3, P_TEXT = 4 };

struct Prim {
    uint8_t type;
    uint8_t anchor;      // text: 0 start, 1 middle, 2 end
    uint16_t color;
    int16_t a, b, c, d, e, f;  // see build-assets.mjs primC()
    const char* text;
};

struct Map { float min, max, start, sweep; };

struct Needle {
    uint8_t bind, field, style;  // field: 0 value, 1 hour, 2 minute; style: 0 taper, 1 bar, 2 line
    int16_t cx, cy, len, tail, wBase, wTip;
    uint16_t color;
    uint8_t hasShadow; int16_t shDx, shDy; uint16_t shColor;
    uint8_t hasCap; int16_t capR, capRing; uint16_t capColor, capRingColor;
    Map map;
};

struct Readout { uint8_t bind; int16_t x, y, size; uint16_t color; uint8_t precision; float step; const char* sample; };
struct Ring { uint8_t bind; int16_t cx, cy, r0, r1; Map map; uint16_t color, track; };

// Telemetry binding. factor/offset convert the controller's base unit to the
// display unit; they are written by the generator from the same table the
// designer uses, so firmware and previews cannot disagree.
struct Binding { const char* key; const char* field; const char* unit; float factor, offset; uint8_t verified, isClock; };

struct Palette { uint16_t warning, alarm, stale, ok, lost, sim; };

struct Face {
    const char* gauge; const char* theme;
    const Prim* prims; uint16_t nPrims;
    const Needle* needles; uint8_t nNeedles;
    const Readout* readouts; uint8_t nReadouts;
    const Ring* rings; uint8_t nRings;
    const Binding* bindings; uint8_t nBindings;
    Palette pal;
    int16_t statusX, statusY, statusR;
    int16_t warnX, warnY, warnSize;
};

struct Slot { const char* profile; const char* slot; uint8_t theme, unitset; const uint8_t* gauges; uint8_t nGauges; uint16_t pollMs, staleMs; };

struct Track { const char* key; const float* t; const float* v; uint8_t n; };
struct Window { const char* key; float from, to; uint8_t health, severity; };
struct Scenario { const char* name; float duration; const Track* tracks; uint8_t nTracks; const Window* windows; uint8_t nWindows; const float* offline; uint8_t nOffline; };

enum Health : uint8_t { H_OK = 0, H_NO_READING, H_FAULT, H_OUT_OF_RANGE, H_DISABLED, H_NOT_FITTED, H_NO_DATA, H_UNVERIFIED };

}  // namespace sg
