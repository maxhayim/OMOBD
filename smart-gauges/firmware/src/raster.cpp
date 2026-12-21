#include "raster.h"
#include <math.h>

namespace sg {

static inline float clamp01(float v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline int imin(int a, int b) { return a < b ? a : b; }
static const float DEG = 3.14159265358979f / 180.0f;

uint16_t blend565(uint16_t dst, uint16_t src, uint8_t a) {
    if (a == 255) return src;
    if (a == 0) return dst;
    uint32_t inv = 255 - a;
    uint32_t r = (((src >> 11) & 31) * a + ((dst >> 11) & 31) * inv + 127) / 255;
    uint32_t g = (((src >> 5) & 63) * a + ((dst >> 5) & 63) * inv + 127) / 255;
    uint32_t b = ((src & 31) * a + (dst & 31) * inv + 127) / 255;
    return (uint16_t)((r << 11) | (g << 5) | b);
}

static inline void plot(Surface& s, int x, int y, uint16_t c, float cov) {
    if (cov <= 0.0f || x < 0 || y < 0 || x >= s.w || y >= s.h) return;
    uint16_t& d = s.px[y * s.w + x];
    d = blend565(d, c, (uint8_t)(clamp01(cov) * 255.0f + 0.5f));
}

// Coverage of an annulus at distance d from the centre (1 px soft edge)
static inline float annulusCov(float d, float r0, float r1) {
    return clamp01(r1 - d + 0.5f) * clamp01(d - r0 + 0.5f);
}

void fillRing(Surface& s, float cx, float cy, float r0, float r1, uint16_t c) {
    int x0 = imax(0, (int)floorf(cx - r1 - 1)), x1 = imin(s.w - 1, (int)ceilf(cx + r1 + 1));
    int y0 = imax(0, (int)floorf(cy - r1 - 1)), y1 = imin(s.h - 1, (int)ceilf(cy + r1 + 1));
    for (int y = y0; y <= y1; y++) {
        float dy = y + 0.5f - cy;
        for (int x = x0; x <= x1; x++) {
            float dx = x + 0.5f - cx;
            plot(s, x, y, c, annulusCov(sqrtf(dx * dx + dy * dy), r0, r1));
        }
    }
}

void fillCircle(Surface& s, float cx, float cy, float r, uint16_t c) { fillRing(s, cx, cy, -1.0f, r, c); }

void fillArc(Surface& s, float cx, float cy, float r0, float r1, float a0, float a1, uint16_t c) {
    if (a1 - a0 >= 360.0f) { fillRing(s, cx, cy, r0, r1, c); return; }
    int x0 = imax(0, (int)floorf(cx - r1 - 1)), x1 = imin(s.w - 1, (int)ceilf(cx + r1 + 1));
    int y0 = imax(0, (int)floorf(cy - r1 - 1)), y1 = imin(s.h - 1, (int)ceilf(cy + r1 + 1));
    float mid = (a0 + a1) * 0.5f, half = (a1 - a0) * 0.5f;
    for (int y = y0; y <= y1; y++) {
        float dy = y + 0.5f - cy;
        for (int x = x0; x <= x1; x++) {
            float dx = x + 0.5f - cx;
            float d = sqrtf(dx * dx + dy * dy);
            float cov = annulusCov(d, r0, r1);
            if (cov <= 0) continue;
            float a = atan2f(dy, dx) / DEG;
            float rel = fmodf(a - mid + 540.0f, 360.0f) - 180.0f;  // -180..180 from the arc centre
            float edgePx = (half - fabsf(rel)) * DEG * d;           // distance to the radial edge
            plot(s, x, y, c, cov * clamp01(edgePx + 0.5f));
        }
    }
}

void fillConvex(Surface& s, const Pt* p, int n, uint16_t c, uint8_t alpha) {
    if (n < 3) return;
    float minx = p[0].x, maxx = p[0].x, miny = p[0].y, maxy = p[0].y, area = 0;
    for (int i = 0; i < n; i++) {
        minx = fminf(minx, p[i].x); maxx = fmaxf(maxx, p[i].x);
        miny = fminf(miny, p[i].y); maxy = fmaxf(maxy, p[i].y);
        const Pt& a = p[i]; const Pt& b = p[(i + 1) % n];
        area += a.x * b.y - b.x * a.y;
    }
    float sign = area >= 0 ? 1.0f : -1.0f;
    int x0 = imax(0, (int)floorf(minx - 1)), x1 = imin(s.w - 1, (int)ceilf(maxx + 1));
    int y0 = imax(0, (int)floorf(miny - 1)), y1 = imin(s.h - 1, (int)ceilf(maxy + 1));
    float scale = alpha / 255.0f;
    for (int y = y0; y <= y1; y++) {
        float py = y + 0.5f;
        for (int x = x0; x <= x1; x++) {
            float px = x + 0.5f, dmin = 1e9f;
            for (int i = 0; i < n; i++) {
                const Pt& a = p[i]; const Pt& b = p[(i + 1) % n];
                float ex = b.x - a.x, ey = b.y - a.y, len = sqrtf(ex * ex + ey * ey);
                if (len < 1e-6f) continue;
                float dist = sign * (ex * (py - a.y) - ey * (px - a.x)) / len;  // >0 inside
                if (dist < dmin) dmin = dist;
            }
            plot(s, x, y, c, clamp01(dmin + 0.5f) * scale);
        }
    }
}

void thickLine(Surface& s, float x0, float y0, float x1, float y1, float w, uint16_t c) {
    float dx = x1 - x0, dy = y1 - y0, len = sqrtf(dx * dx + dy * dy);
    if (len < 1e-6f) return;
    float nx = -dy / len * w * 0.5f, ny = dx / len * w * 0.5f;
    Pt q[4] = {{x0 + nx, y0 + ny}, {x1 + nx, y1 + ny}, {x1 - nx, y1 - ny}, {x0 - nx, y0 - ny}};
    fillConvex(s, q, 4, c);
}

void drawPrim(Surface& s, const Prim& p) {
    const float Q = 0.25f;
    switch (p.type) {
        case P_CIRCLE: fillCircle(s, p.a * Q, p.b * Q, p.c * Q, p.color); break;
        case P_RING: fillRing(s, p.a * Q, p.b * Q, p.c * Q, p.d * Q, p.color); break;
        case P_ARC: fillArc(s, p.a * Q, p.b * Q, p.c * Q, p.d * Q, p.e * 0.1f, p.f * 0.1f, p.color); break;
        case P_LINE: thickLine(s, p.a * Q, p.b * Q, p.c * Q, p.d * Q, p.e * Q, p.color); break;
        default: break;  // text: platform
    }
}

int needlePolygon(const Needle& n, float cx, float cy, float angle, Pt out[6]) {
    const float Q = 0.25f;
    float a = angle * DEG, ux = cosf(a), uy = sinf(a), px = -uy, py = ux;
    float len = n.len * Q, tail = n.tail * Q, hb = n.wBase * Q / 2, ht = n.wTip * Q / 2;
    float tipX = cx + ux * len, tipY = cy + uy * len, tailX = cx - ux * tail, tailY = cy - uy * tail;
    if (n.style == 2) {
        out[0] = {tailX + px * ht, tailY + py * ht}; out[1] = {tipX + px * ht, tipY + py * ht};
        out[2] = {tipX - px * ht, tipY - py * ht}; out[3] = {tailX - px * ht, tailY - py * ht};
        return 4;
    }
    if (n.style == 1) {
        out[0] = {tailX + px * hb, tailY + py * hb}; out[1] = {tipX + px * hb * 0.8f, tipY + py * hb * 0.8f};
        out[2] = {tipX - px * hb * 0.8f, tipY - py * hb * 0.8f}; out[3] = {tailX - px * hb, tailY - py * hb};
        return 4;
    }
    out[0] = {tailX + px * hb * 0.7f, tailY + py * hb * 0.7f}; out[1] = {cx + px * hb, cy + py * hb};
    out[2] = {tipX + px * ht, tipY + py * ht}; out[3] = {tipX - px * ht, tipY - py * ht};
    out[4] = {cx - px * hb, cy - py * hb}; out[5] = {tailX - px * hb * 0.7f, tailY - py * hb * 0.7f};
    return 6;
}

void drawNeedle(Surface& s, const Needle& n, float angle, uint16_t color, bool shadow) {
    Pt p[6];
    float cx = n.cx * 0.25f, cy = n.cy * 0.25f;
    if (shadow && n.hasShadow) {
        int k = needlePolygon(n, cx + n.shDx * 0.25f, cy + n.shDy * 0.25f, angle, p);
        fillConvex(s, p, k, n.shColor, 140);
    }
    int k = needlePolygon(n, cx, cy, angle, p);
    fillConvex(s, p, k, color);
    if (n.hasCap) {
        fillCircle(s, cx, cy, n.capR * 0.25f + n.capRing * 0.125f, n.capRingColor);
        fillCircle(s, cx, cy, n.capR * 0.25f - n.capRing * 0.125f, n.capColor);
    }
}

}  // namespace sg
