#include "gauge_core.h"
#include <stdio.h>
#include <string.h>
#include <ArduinoJson.h>

namespace sg {

float valueToAngle(const Map& m, float v) {
    if (isnan(v) || isinf(v)) return NAN;
    float span = m.max - m.min;
    if (!(span > 0)) return m.start;
    float t = (v - m.min) / span;
    if (t < 0) t = 0;
    if (t > 1) t = 1;
    return m.start + t * m.sweep;
}

void formatValue(char* buf, size_t len, float v, uint8_t precision, float step) {
    if (isnan(v) || isinf(v)) { snprintf(buf, len, "-"); return; }
    if (step > 0) v = roundf(v / step) * step;
    snprintf(buf, len, "%.*f", (int)precision, (double)v);
}

static uint8_t healthFrom(const char* h) {
    if (!h) return H_NO_DATA;
    if (!strcmp(h, "ok")) return H_OK;
    if (!strcmp(h, "no_reading")) return H_NO_READING;
    if (!strcmp(h, "fault")) return H_FAULT;
    if (!strcmp(h, "out_of_range")) return H_OUT_OF_RANGE;
    if (!strcmp(h, "disabled")) return H_DISABLED;
    return H_NO_DATA;
}

bool parseLive(const char* json, size_t len, const Binding* b, uint8_t n, Reading* out, uint32_t* seq) {
    JsonDocument doc;
    if (deserializeJson(doc, json, len)) return false;
    JsonArrayConst ch = doc["channels"];
    if (ch.isNull()) return false;
    if (seq) *seq = doc["seq"] | 0u;
    JsonObjectConst derived = doc["derived"];
    for (uint8_t i = 0; i < n; i++) {
        Reading r;
        if (b[i].isClock) continue;
        if (!b[i].verified) { r.health = H_UNVERIFIED; out[i] = r; continue; }
        float base = NAN;
        if (!strncmp(b[i].key, "derived.", 8)) {
            JsonVariantConst d = derived[b[i].key + 8];
            if (d.isNull()) { r.health = H_NOT_FITTED; out[i] = r; continue; }
            JsonVariantConst v = d[b[i].field];
            r.health = v.is<float>() ? H_OK : H_NO_READING;
            if (r.health == H_OK) base = v.as<float>();
        } else {
            r.health = H_NOT_FITTED;
            for (JsonObjectConst c : ch) {
                const char* key = c["key"];
                if (!key || strcmp(key, b[i].key)) continue;
                r.health = healthFrom(c["health"]);
                r.severity = c["severity"] | 0;
                JsonVariantConst v = c["base"];
                if (r.health == H_OK && v.is<float>()) base = v.as<float>();
                else if (r.health == H_OK) r.health = H_NO_READING;
                break;
            }
        }
        r.value = isnan(base) ? NAN : base * b[i].factor + b[i].offset;
        out[i] = r;
    }
    return true;
}

static float interp(const Track& tr, float t) {
    if (!tr.n) return NAN;
    if (t <= tr.t[0]) return tr.v[0];
    for (uint8_t i = 1; i < tr.n; i++) {
        if (t <= tr.t[i]) {
            float v0 = tr.v[i - 1], v1 = tr.v[i];
            if (isnan(v0) || isnan(v1)) return NAN;
            return v0 + (v1 - v0) * (t - tr.t[i - 1]) / (tr.t[i] - tr.t[i - 1]);
        }
    }
    return tr.v[tr.n - 1];
}

bool simulate(const Scenario& sc, float tAbs, const Binding* b, uint8_t n, Reading* out) {
    float t = fmodf(tAbs, sc.duration);
    if (t < 0) t += sc.duration;
    for (uint8_t i = 0; i < sc.nOffline; i++)
        if (t >= sc.offline[2 * i] && t < sc.offline[2 * i + 1]) return false;
    for (uint8_t i = 0; i < n; i++) {
        if (b[i].isClock) continue;
        Reading r;
        r.health = H_NOT_FITTED;
        for (uint8_t k = 0; k < sc.nTracks; k++) {
            if (strcmp(sc.tracks[k].key, b[i].key)) continue;
            float base = interp(sc.tracks[k], t);
            r.health = isnan(base) ? H_NO_READING : H_OK;
            for (uint8_t w = 0; w < sc.nWindows; w++) {
                const Window& win = sc.windows[w];
                if (strcmp(win.key, b[i].key) || t < win.from || t >= win.to) continue;
                if (win.health) r.health = win.health;
                if (win.severity) r.severity = win.severity;
            }
            r.value = r.health == H_OK ? base * b[i].factor + b[i].offset : NAN;
            break;
        }
        if (!b[i].verified) { r = Reading(); r.health = H_UNVERIFIED; }
        out[i] = r;
    }
    return true;
}

void clockReadings(int hour, int minute, int second, const Binding* b, uint8_t n, Reading* out) {
    for (uint8_t i = 0; i < n; i++) {
        if (!b[i].isClock) continue;
        Reading r;
        r.health = hour < 0 ? H_NO_DATA : H_OK;
        r.hour = (hour % 12) + minute / 60.0f;
        r.minute = minute + second / 60.0f;
        out[i] = r;
    }
}

const char* warningText(const Reading* r, uint8_t n, bool stale, bool* alarm) {
    *alarm = false;
    if (stale) return "NO DATA";
    uint8_t worst = 0;
    const char* sick = nullptr;
    for (uint8_t i = 0; i < n; i++) {
        if (r[i].severity > worst) worst = r[i].severity;
        if (!sick) switch (r[i].health) {
            case H_NO_READING: sick = "NO SIGNAL"; break;
            case H_FAULT: sick = "FAULT"; break;
            case H_OUT_OF_RANGE: sick = "RANGE"; break;
            case H_DISABLED: sick = "OFF"; break;
            case H_NOT_FITTED: sick = "NOT FITTED"; break;
            case H_UNVERIFIED: sick = "NO SOURCE"; break;
            default: break;
        }
    }
    if (worst >= 3) { *alarm = true; return "ALARM"; }
    if (worst == 2) return "WARNING";
    return sick;
}

Gesture GestureRecognizer::update(uint32_t now, bool touched, int x, int y) {
    if (touched) {
        if (!down_) {
            down_ = true; moved_ = false; longFired_ = false;
            downMs_ = now; x0_ = x_ = x; y0_ = y_ = y;
            return G_NONE;
        }
        x_ = x; y_ = y;
        int dx = x_ - x0_, dy = y_ - y0_;
        if (dx * dx + dy * dy > cfg_.slopPx * cfg_.slopPx) moved_ = true;
        if (!moved_ && !longFired_ && (uint32_t)(now - downMs_) >= cfg_.longMs) {
            longFired_ = true;
            pendingTap_ = false;
            return G_LONG_PRESS;
        }
        return G_NONE;
    }
    if (down_) {  // released
        down_ = false;
        if (longFired_) return G_NONE;
        int dx = x_ - x0_, dy = y_ - y0_;
        int adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
        if (moved_) {
            pendingTap_ = false;
            if (adx >= ady && adx >= cfg_.swipeMinPx) return dx < 0 ? G_SWIPE_LEFT : G_SWIPE_RIGHT;
            if (ady > adx && ady >= cfg_.swipeMinPx) return dy < 0 ? G_SWIPE_UP : G_SWIPE_DOWN;
            return G_NONE;  // short drag: ignored, never a tap
        }
        if ((uint32_t)(now - downMs_) > cfg_.tapMaxMs) return G_NONE;
        if (pendingTap_ && (uint32_t)(now - tapUpMs_) <= cfg_.doubleGapMs) { pendingTap_ = false; return G_DOUBLE_TAP; }
        pendingTap_ = true; tapUpMs_ = now;
        return G_NONE;
    }
    if (pendingTap_ && (uint32_t)(now - tapUpMs_) > cfg_.doubleGapMs) { pendingTap_ = false; return G_TAP; }
    return G_NONE;
}

const char* gestureName(Gesture g) {
    static const char* const names[] = {"none", "tap", "double-tap", "long-press", "swipe-left", "swipe-right", "swipe-up", "swipe-down"};
    return g <= G_SWIPE_DOWN ? names[g] : "?";
}

}  // namespace sg
