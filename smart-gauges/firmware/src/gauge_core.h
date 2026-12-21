// Pure gauge logic shared by the firmware and its host tests: value mapping,
// /api/live parsing, staleness, simulation and touch gestures.
#pragma once
#include <math.h>
#include <stddef.h>
#include <stdint.h>
#include "sg_types.h"

namespace sg {

// One binding's current state, in display units.
struct Reading {
    float value = NAN;           // NAN = no valid reading
    uint8_t health = H_NO_DATA;
    uint8_t severity = 0;        // controller rule severity: 0 none .. 3 alarm
    float hour = 0, minute = 0;  // clock bindings
};

float valueToAngle(const Map& m, float v);  // NAN in, NAN out; pegs at the stops

// "—" for NAN; otherwise rounded to step (if > 0) with fixed precision.
void formatValue(char* buf, size_t len, float v, uint8_t precision, float step);

// Parse an OMOBD /api/live document into readings for the given bindings.
// Returns false if the document is not a valid live document (readings untouched).
bool parseLive(const char* json, size_t len, const Binding* b, uint8_t n, Reading* out, uint32_t* seq);

// Link freshness: readings older than staleMs are never shown as current.
struct Link {
    uint32_t lastOkMs = 0;
    bool everOk = false;
    void ok(uint32_t now) { lastOkMs = now; everOk = true; }
    bool stale(uint32_t now, uint32_t staleMs) const { return !everOk || (uint32_t)(now - lastOkMs) > staleMs; }
};

// Simulated readings at time t (seconds, looped). Returns false while the
// scenario simulates a lost controller link.
bool simulate(const Scenario& sc, float tSec, const Binding* b, uint8_t n, Reading* out);

// Clock bindings from a time of day.
void clockReadings(int hour, int minute, int second, const Binding* b, uint8_t n, Reading* out);

// Worst state across a face's readings, for the warning line.
// Returns text or nullptr; *alarm = true for ALARM.
const char* warningText(const Reading* r, uint8_t n, bool stale, bool* alarm);

// ---- touch gestures ----------------------------------------------------------
enum Gesture : uint8_t { G_NONE = 0, G_TAP, G_DOUBLE_TAP, G_LONG_PRESS, G_SWIPE_LEFT, G_SWIPE_RIGHT, G_SWIPE_UP, G_SWIPE_DOWN };

struct GestureConfig {
    uint16_t tapMaxMs = 300;      // longer touches are not taps
    uint16_t doubleGapMs = 280;   // second tap within this = double tap (single tap waits this long)
    uint16_t longMs = 700;
    uint16_t swipeMinPx = 80;     // set from the display size
    uint16_t slopPx = 18;         // movement still counted as a tap
};

class GestureRecognizer {
public:
    explicit GestureRecognizer(const GestureConfig& c = GestureConfig()) : cfg_(c) {}
    void configure(const GestureConfig& c) { cfg_ = c; }
    // Call every loop with the current touch state; returns at most one gesture.
    Gesture update(uint32_t now, bool touched, int x, int y);
private:
    GestureConfig cfg_;
    bool down_ = false, moved_ = false, longFired_ = false, pendingTap_ = false;
    uint32_t downMs_ = 0, tapUpMs_ = 0;
    int x0_ = 0, y0_ = 0, x_ = 0, y_ = 0;
};

const char* gestureName(Gesture g);

}  // namespace sg
