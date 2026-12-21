// Host tests for the smart-gauge firmware core: pio test -e native
#include <unity.h>
#include <math.h>
#include <string.h>
#include <algorithm>
#include <vector>
#include "../../src/gauge_core.h"
#include "../../src/raster.h"
#include "../../src/generated/gauge_assets.h"
#include "vectors.h"

// the core is compiled into the test (build_src is off for native)
#include "../../src/gauge_core.cpp"
#include "../../src/raster.cpp"

using namespace sg;
using namespace sg::assets;

void setUp() {}
void tearDown() {}

static void near(float want, float got, float tol, const char* what) {
    if (isnan(want)) { TEST_ASSERT_TRUE_MESSAGE(isnan(got), what); return; }
    TEST_ASSERT_FLOAT_WITHIN_MESSAGE(tol, want, got, what);
}

void test_assets_consistent() {
    TEST_ASSERT_EQUAL(N_UNITSETS * N_GAUGES * N_THEMES, sizeof(FACES) / sizeof(FACES[0]));
    for (size_t i = 0; i < sizeof(FACES) / sizeof(FACES[0]); i++) {
        const Face& f = FACES[i];
        TEST_ASSERT_TRUE(f.nPrims > 0);
        for (uint8_t k = 0; k < f.nNeedles; k++) TEST_ASSERT_TRUE(f.needles[k].bind < f.nBindings);
        for (uint8_t k = 0; k < f.nReadouts; k++) TEST_ASSERT_TRUE(f.readouts[k].bind < f.nBindings);
    }
    for (uint16_t i = 0; i < N_SLOTS; i++) {
        TEST_ASSERT_TRUE(SLOTS[i].theme < N_THEMES);
        for (uint8_t k = 0; k < SLOTS[i].nGauges; k++) TEST_ASSERT_TRUE(SLOTS[i].gauges[k] < N_GAUGES);
    }
}

void test_needle_parity_with_js() {
    for (const auto& v : vec::NEEDLES) {
        const Needle& n = FACES[v.face].needles[0];
        float a = valueToAngle(n.map, v.value);
        near(v.angle, a, 1e-3f, "angle");
        Pt p[6];
        int k = needlePolygon(n, n.cx * 0.25f, n.cy * 0.25f, a, p);
        TEST_ASSERT_EQUAL(v.n, k);
        for (int i = 0; i < k; i++) { near(v.pts[i].x, p[i].x, 0.01f, "x"); near(v.pts[i].y, p[i].y, 0.01f, "y"); }
    }
}

void test_parse_parity_with_js() {
    for (const auto& v : vec::PARSES) {
        const Face& f = FACES[v.face];
        Reading r[4];
        uint32_t seq = 0;
        TEST_ASSERT_TRUE(parseLive(vec::LIVE_JSON, strlen(vec::LIVE_JSON), f.bindings, f.nBindings, r, &seq));
        TEST_ASSERT_EQUAL_UINT32(7, seq);
        char msg[64];
        snprintf(msg, sizeof msg, "face %d (%s) binding %d", v.face, f.gauge, v.binding);
        near(v.value, r[v.binding].value, 1e-3f, msg);
        TEST_ASSERT_EQUAL_MESSAGE(v.health, r[v.binding].health, msg);
        TEST_ASSERT_EQUAL_MESSAGE(v.severity, r[v.binding].severity, msg);
    }
}

void test_sim_parity_with_js() {
    for (const auto& v : vec::SIMS) {
        const Face& f = FACES[v.face];
        Reading r[4];
        bool online = simulate(SCENARIOS[v.scenario], v.t, f.bindings, f.nBindings, r);
        TEST_ASSERT_EQUAL(v.online, online ? 1 : 0);
        if (!online) continue;
        near(v.value, r[0].value, 1e-3f, f.gauge);
        TEST_ASSERT_EQUAL(v.health, r[0].health);
        TEST_ASSERT_EQUAL(v.severity, r[0].severity);
    }
}

void test_parse_rejects_garbage() {
    const Face& f = FACES[0];
    Reading r[4];
    r[0].value = 42;
    TEST_ASSERT_FALSE(parseLive("not json", 8, f.bindings, f.nBindings, r, nullptr));
    TEST_ASSERT_FALSE(parseLive("{\"seq\":1}", 9, f.bindings, f.nBindings, r, nullptr));
    TEST_ASSERT_EQUAL_FLOAT(42, r[0].value);  // untouched on failure
}

void test_parse_missing_and_null_fields() {
    const Face& f = FACES[0];  // a metric face; binding 0
    Reading r[4];
    const char* doc = "{\"seq\":3,\"channels\":[{\"key\":\"ENGINE_RPM\",\"health\":\"ok\"}],\"derived\":{}}";
    TEST_ASSERT_TRUE(parseLive(doc, strlen(doc), f.bindings, f.nBindings, r, nullptr));
    if (!strcmp(f.bindings[0].key, "ENGINE_RPM")) {
        TEST_ASSERT_TRUE(isnan(r[0].value));
        TEST_ASSERT_EQUAL(H_NO_READING, r[0].health);  // "ok" without a value is not a reading
    }
}

void test_value_to_angle_pegs() {
    Map m{0, 100, 135, 270};
    TEST_ASSERT_EQUAL_FLOAT(135, valueToAngle(m, -5));
    TEST_ASSERT_EQUAL_FLOAT(405, valueToAngle(m, 500));
    TEST_ASSERT_TRUE(isnan(valueToAngle(m, NAN)));
    TEST_ASSERT_TRUE(isnan(valueToAngle(m, INFINITY)));
}

void test_format() {
    char b[16];
    formatValue(b, sizeof b, 2347, 0, 10); TEST_ASSERT_EQUAL_STRING("2350", b);
    formatValue(b, sizeof b, 0.618f, 2, 0); TEST_ASSERT_EQUAL_STRING("0.62", b);
    formatValue(b, sizeof b, NAN, 1, 0); TEST_ASSERT_EQUAL_STRING("-", b);
}

void test_link_staleness() {
    Link l;
    TEST_ASSERT_TRUE(l.stale(1000, 2000));  // never connected
    l.ok(1000);
    TEST_ASSERT_FALSE(l.stale(2500, 2000));
    TEST_ASSERT_TRUE(l.stale(3001, 2000));
    l.ok(0xFFFFFF00u);  // millis() wrap
    TEST_ASSERT_FALSE(l.stale(0x00000100u, 2000));
}

void test_warning_text() {
    Reading r[2];
    r[0].health = H_OK; r[1].health = H_OK;
    bool alarm;
    TEST_ASSERT_NULL(warningText(r, 2, false, &alarm));
    TEST_ASSERT_EQUAL_STRING("NO DATA", warningText(r, 2, true, &alarm));
    r[1].health = H_FAULT;
    TEST_ASSERT_EQUAL_STRING("FAULT", warningText(r, 2, false, &alarm));
    r[0].severity = 2;
    TEST_ASSERT_EQUAL_STRING("WARNING", warningText(r, 2, false, &alarm));
    r[0].severity = 3;
    TEST_ASSERT_EQUAL_STRING("ALARM", warningText(r, 2, false, &alarm));
    TEST_ASSERT_TRUE(alarm);
}

static Gesture feed(GestureRecognizer& g, uint32_t& t, std::vector<std::pair<uint32_t, int>> steps) {
    // steps: (duration ms, touched x or -1 for released); returns last non-none gesture
    Gesture last = G_NONE;
    for (auto& s : steps) for (uint32_t i = 0; i < s.first; i += 10) {
        t += 10;
        Gesture e = g.update(t, s.second >= 0, s.second >= 0 ? s.second : 0, 200);
        if (e != G_NONE) last = e;
    }
    return last;
}

void test_gestures() {
    GestureConfig c; c.swipeMinPx = 80; c.slopPx = 18;
    uint32_t t = 0;
    GestureRecognizer g(c);
    TEST_ASSERT_EQUAL(G_TAP, feed(g, t, {{100, 200}, {400, -1}}));
    TEST_ASSERT_EQUAL(G_DOUBLE_TAP, feed(g, t, {{80, 200}, {100, -1}, {80, 200}, {400, -1}}));
    TEST_ASSERT_EQUAL(G_LONG_PRESS, feed(g, t, {{900, 200}, {400, -1}}));
    // swipe left: move 150 px during the touch
    Gesture last = G_NONE;
    g.update(t += 10, true, 300, 200);
    for (int x = 300; x >= 150; x -= 15) { Gesture e = g.update(t += 10, true, x, 200); if (e) last = e; }
    Gesture e = g.update(t += 10, false, 0, 0); if (e) last = e;
    TEST_ASSERT_EQUAL(G_SWIPE_LEFT, last);
    // a short drag is neither a tap nor a swipe
    g.update(t += 10, true, 100, 200);
    g.update(t += 10, true, 140, 200);
    TEST_ASSERT_EQUAL(G_NONE, g.update(t += 10, false, 0, 0));
    TEST_ASSERT_EQUAL(G_NONE, feed(g, t, {{400, -1}}));
}

void test_raster_circle_and_aa() {
    std::vector<uint16_t> buf(64 * 64, 0);
    Surface s{buf.data(), 64, 64};
    fillCircle(s, 32, 32, 20, 0xFFFF);
    TEST_ASSERT_EQUAL_HEX16(0xFFFF, buf[32 * 64 + 32]);  // centre filled
    TEST_ASSERT_EQUAL_HEX16(0x0000, buf[2 * 64 + 2]);    // corner untouched
    // some partially covered (blended) edge pixels exist
    int partial = 0;
    for (uint16_t v : buf) if (v != 0 && v != 0xFFFF) partial++;
    TEST_ASSERT_TRUE(partial > 20);
    // area close to pi r^2
    float cov = 0;
    for (uint16_t v : buf) cov += ((v >> 11) & 31) / 31.0f;
    TEST_ASSERT_FLOAT_WITHIN(25.0f, 3.14159f * 400, cov);
}

void test_raster_clips_offscreen() {
    std::vector<uint16_t> buf(16 * 16, 0);
    Surface s{buf.data(), 16, 16};
    fillCircle(s, -100, -100, 50, 0xFFFF);  // entirely off-surface: no writes, no crash
    thickLine(s, -50, 8, 80, 8, 3, 0xF800);
    TEST_ASSERT_EQUAL_HEX16(0xF800, buf[8 * 16 + 8]);
}

void test_render_every_face() {
    // every generated face rasterises inside the surface and lights some pixels
    std::vector<uint16_t> buf(WIDTH * HEIGHT, 0);
    Surface s{buf.data(), WIDTH, HEIGHT};
    for (size_t i = 0; i < sizeof(FACES) / sizeof(FACES[0]); i += 5) {
        const Face& f = FACES[i];
        std::fill(buf.begin(), buf.end(), 0);
        for (uint16_t k = 0; k < f.nPrims; k++) drawPrim(s, f.prims[k]);
        for (uint8_t k = 0; k < f.nNeedles; k++) drawNeedle(s, f.needles[k], f.needles[k].map.start, f.needles[k].color, true);
        for (uint8_t k = 0; k < f.nRings; k++) {
            const Ring& r = f.rings[k];
            fillArc(s, r.cx * 0.25f, r.cy * 0.25f, r.r0 * 0.25f, r.r1 * 0.25f, r.map.start, r.map.start + r.map.sweep, r.track);
        }
        size_t lit = 0;
        for (uint16_t v : buf) if (v) lit++;
        TEST_ASSERT_TRUE_MESSAGE(lit > (size_t)(WIDTH * HEIGHT) / 200, f.theme);
    }
}

void test_blend() {
    TEST_ASSERT_EQUAL_HEX16(0xFFFF, blend565(0x0000, 0xFFFF, 255));
    TEST_ASSERT_EQUAL_HEX16(0x0000, blend565(0x0000, 0xFFFF, 0));
    uint16_t m = blend565(0x0000, 0xFFFF, 128);
    TEST_ASSERT_UINT_WITHIN(1, 16, (m >> 11) & 31);
}

int main() {
    UNITY_BEGIN();
    RUN_TEST(test_assets_consistent);
    RUN_TEST(test_needle_parity_with_js);
    RUN_TEST(test_parse_parity_with_js);
    RUN_TEST(test_sim_parity_with_js);
    RUN_TEST(test_parse_rejects_garbage);
    RUN_TEST(test_parse_missing_and_null_fields);
    RUN_TEST(test_value_to_angle_pegs);
    RUN_TEST(test_format);
    RUN_TEST(test_link_staleness);
    RUN_TEST(test_warning_text);
    RUN_TEST(test_gestures);
    RUN_TEST(test_raster_circle_and_aa);
    RUN_TEST(test_raster_clips_offscreen);
    RUN_TEST(test_render_every_face);
    RUN_TEST(test_blend);
    return UNITY_END();
}
