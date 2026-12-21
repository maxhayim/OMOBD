// Anti-aliased rasteriser for the generated display lists. Draws into an
// RGB565 buffer; no Arduino dependency, so it is tested on the host.
// Text is drawn by the platform (Arduino_GFX); everything else is here.
#pragma once
#include <stdint.h>
#include "sg_types.h"

namespace sg {

struct Surface {
    uint16_t* px;
    int w, h;
};

struct Pt { float x, y; };

uint16_t blend565(uint16_t dst, uint16_t src, uint8_t alpha);

void fillCircle(Surface& s, float cx, float cy, float r, uint16_t color);
void fillRing(Surface& s, float cx, float cy, float r0, float r1, uint16_t color);
// Annular sector between angles a0..a1 (degrees, 0 = 3 o'clock, clockwise, a1 > a0)
void fillArc(Surface& s, float cx, float cy, float r0, float r1, float a0, float a1, uint16_t color);
// Convex polygon, any winding
void fillConvex(Surface& s, const Pt* p, int n, uint16_t color, uint8_t alpha = 255);
void thickLine(Surface& s, float x0, float y0, float x1, float y1, float w, uint16_t color);

// Generated primitives (text is skipped: see drawText in the app)
void drawPrim(Surface& s, const Prim& p);

// Same construction as needlePolygon() in engine/gauge-engine.mjs; host
// tests compare the two through generated vectors.
int needlePolygon(const Needle& n, float cx, float cy, float angleDeg, Pt out[6]);
void drawNeedle(Surface& s, const Needle& n, float angleDeg, uint16_t color, bool shadow);

}  // namespace sg
