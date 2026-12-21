// OMOBD Smart Gauge: display-client prototype for the Waveshare
// ESP32-S3-Touch-AMOLED-1.75.
//
// Reads GET /api/live from the OMOBD controller over Wi-Fi and draws the
// gauge faces generated from the shared master design. Monitoring only: it
// controls nothing, and if it fails the controller carries on unaffected.
//
// STATUS: compile-verified only. Not yet run on hardware.

#include <Arduino.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>
#include <Wire.h>
#include <esp_heap_caps.h>
#include <Arduino_GFX_Library.h>
#include "TouchDrvCSTXXX.hpp"

#include "board_amoled175.h"
#include "gauge_core.h"
#include "raster.h"
#include "generated/gauge_assets.h"

using namespace sg;
using namespace sg::assets;

#define SG_FW_VERSION "0.1.0-prototype"

// ------------------------------------------------------------------ state ----
struct Settings {
    uint16_t slot = 0;          // index into SLOTS (profile + gauge position)
    uint8_t theme = 255;        // 255 = profile default
    uint8_t unitset = 255;      // 255 = profile default
    uint8_t page = 0;
    uint8_t brightness = 160;
    bool sim = false;           // simulated data, always labelled SIM
    uint8_t scenario = 0;
    bool digital = false;       // double tap: hide needle, large number
    bool locked = false;        // touch lock: only long-press works
    bool sweep = true;          // startup needle sweep
    char ssid[33] = "";
    char pass[65] = "";
    char host[40] = "192.168.4.1";
};

static Settings S;
static Preferences prefs;

static Arduino_DataBus* bus = nullptr;
static Arduino_CO5300* panel = nullptr;
static Arduino_Canvas* canvas = nullptr;
static uint16_t* frame = nullptr;
static uint16_t* bg = nullptr;
static Surface surf;
static TouchDrvCST92xx touch;
static bool touchOk = false;
static GestureRecognizer gestures;

static SemaphoreHandle_t mtx;
static Reading netReadings[4];
static const Face* netFace = nullptr;  // face the readings belong to
static const Face* volatile wantFace = nullptr;
static Link ctrlLink;
static uint32_t netSeq = 0, netErrors = 0;

static const Face* bgFace = nullptr;
static float needleAngle[3];
static bool menuOpen = false;
static uint8_t menuItem = 0;
static int32_t clockOffsetS = -1;  // seconds of day at millis()=0; -1 = not set
static uint32_t lastShiftMs = 0;
static int8_t shiftX = 0, shiftY = 0;

static const Slot& slot() { return SLOTS[S.slot % N_SLOTS]; }
static uint8_t themeIdx() { return S.theme == 255 ? slot().theme : S.theme % N_THEMES; }
static uint8_t unitIdx() { return S.unitset == 255 ? slot().unitset : S.unitset % N_UNITSETS; }
static const Face& currentFace() {
    const Slot& s = slot();
    uint8_t g = s.gauges[S.page % s.nGauges];
    return FACES[(unitIdx() * N_GAUGES + g) * N_THEMES + themeIdx()];
}

// --------------------------------------------------------------- settings ----
static void loadSettings() {
    prefs.begin("omobd-gauge", true);
    if (prefs.getBytesLength("s") == sizeof(Settings)) prefs.getBytes("s", &S, sizeof(Settings));
    prefs.end();
    S.ssid[sizeof S.ssid - 1] = S.pass[sizeof S.pass - 1] = S.host[sizeof S.host - 1] = 0;
    if (S.slot >= N_SLOTS) S.slot = 0;  // safe defaults after a firmware change
    if (S.scenario >= N_SCENARIOS) S.scenario = 0;
}
static void saveSettings() {
    prefs.begin("omobd-gauge", false);
    prefs.putBytes("s", &S, sizeof(Settings));
    prefs.end();
}

// ------------------------------------------------------------------- text ----
// Built-in 5x7 font scaled to the generated size (em px * 0.72 = cap height).
static uint8_t textScale(float sizePx) {
    int s = (int)lroundf(sizePx * 0.72f / 7.0f);
    return s < 1 ? 1 : (s > 12 ? 12 : s);
}
static void drawText(float x, float y, float sizePx, uint8_t anchor, const char* str, uint16_t color) {
    uint8_t sc = textScale(sizePx);
    int w = (int)strlen(str) * 6 * sc - sc;
    int x0 = (int)x - (anchor == 1 ? w / 2 : anchor == 2 ? w : 0);
    int y0 = (int)y - (7 * sc) / 2;
    canvas->setTextSize(sc);
    canvas->setTextColor(color);
    for (const char* p = str; *p; p++) {
        if ((uint8_t)*p == 0xF8) {  // degree sign: drawn as a small ring
            fillRing(surf, x0 + 2.5f * sc, y0 + 1.5f * sc, 0.8f * sc, 1.8f * sc, color);
        } else {
            canvas->setCursor(x0, y0);
            canvas->print(*p);
        }
        x0 += 6 * sc;
    }
}

// --------------------------------------------------------------- telemetry ----
static void netTask(void*) {
    for (;;) {
        const Face* f = wantFace;
        if (S.sim || !f || !S.ssid[0]) { vTaskDelay(pdMS_TO_TICKS(200)); continue; }
        if (WiFi.status() != WL_CONNECTED) {
            static uint32_t lastTry = 0;
            if (millis() - lastTry > 5000) { lastTry = millis(); WiFi.disconnect(); WiFi.begin(S.ssid, S.pass); }
            vTaskDelay(pdMS_TO_TICKS(250));
            continue;
        }
        HTTPClient http;
        http.setTimeout(600);
        http.setConnectTimeout(600);
        char url[64];
        snprintf(url, sizeof url, "http://%s/api/live", S.host);
        Reading tmp[4];
        uint32_t seq = 0;
        if (http.begin(url) && http.GET() == 200) {
            String body = http.getString();
            if (parseLive(body.c_str(), body.length(), f->bindings, f->nBindings, tmp, &seq)) {
                xSemaphoreTake(mtx, portMAX_DELAY);
                memcpy(netReadings, tmp, sizeof tmp);
                netFace = f;
                netSeq = seq;
                ctrlLink.ok(millis());
                xSemaphoreGive(mtx);
            } else netErrors++;
        } else netErrors++;
        http.end();
        vTaskDelay(pdMS_TO_TICKS(slot().pollMs));
    }
}

// ------------------------------------------------------------------ render ----
static void buildBackground(const Face& f) {
    memset(frame, 0, (size_t)WIDTH * HEIGHT * 2);
    for (uint16_t i = 0; i < f.nPrims; i++) {
        const Prim& p = f.prims[i];
        if (p.type == P_TEXT) drawText(p.a * 0.25f, p.b * 0.25f, p.c * 0.25f, p.anchor, p.text, p.color);
        else drawPrim(surf, p);
    }
    memcpy(bg, frame, (size_t)WIDTH * HEIGHT * 2);
    bgFace = &f;
    for (float& a : needleAngle) a = NAN;
}

static uint16_t sevColor(const Face& f, uint8_t sev, uint16_t normal) {
    return sev >= 3 ? f.pal.alarm : sev == 2 ? f.pal.warning : normal;
}

static void renderGauge(const Face& f, const Reading* r, bool stale, float dt, float sweepT) {
    if (bgFace != &f) buildBackground(f);
    memcpy(frame, bg, (size_t)WIDTH * HEIGHT * 2);
    for (uint8_t i = 0; i < f.nRings; i++) {
        const Ring& g = f.rings[i];
        float cx = g.cx * 0.25f, cy = g.cy * 0.25f, r0 = g.r0 * 0.25f, r1 = g.r1 * 0.25f;
        fillArc(surf, cx, cy, r0, r1, g.map.start, g.map.start + g.map.sweep, g.track);
        float a = valueToAngle(g.map, r[g.bind].value);
        if (!stale && !isnan(a) && a > g.map.start + 0.5f) fillArc(surf, cx, cy, r0, r1, g.map.start, a, sevColor(f, r[g.bind].severity, g.color));
    }
    bool digital = S.digital && f.nReadouts > 0;
    for (uint8_t i = 0; i < f.nNeedles && i < 3 && !digital; i++) {
        const Needle& n = f.needles[i];
        const Reading& rd = r[n.bind];
        float v = n.field == 1 ? rd.hour : n.field == 2 ? rd.minute : rd.value;
        if (n.field && rd.health != H_OK) v = NAN;
        float target = valueToAngle(n.map, v);
        bool valid = !stale && !isnan(target);
        if (sweepT >= 0) { target = n.map.start + n.map.sweep * (sweepT < 0.5f ? sweepT * 2 : 2 - sweepT * 2); valid = true; }
        if (isnan(target)) target = n.map.start;  // no data: rest at the stop, greyed
        float& a = needleAngle[i];
        if (isnan(a) || n.field || sweepT >= 0) a = target;
        else a += (target - a) * fminf(1.0f, dt / 0.15f);  // ~150 ms smoothing
        drawNeedle(surf, n, a, valid ? sevColor(f, rd.severity, n.color) : f.pal.stale, valid);
    }
    for (uint8_t i = 0; i < f.nReadouts; i++) {
        const Readout& o = f.readouts[i];
        char buf[16];
        formatValue(buf, sizeof buf, stale ? NAN : r[o.bind].value, o.precision, o.step);
        float size = o.size * 0.25f * (digital ? 1.8f : 1.0f);
        float y = digital ? HEIGHT / 2.0f : o.y * 0.25f;
        drawText(o.x * 0.25f, y, size, 1, buf, stale ? f.pal.stale : sevColor(f, r[o.bind].severity, o.color));
    }
    bool alarm = false;
    const char* msg = warningText(r, f.nBindings, stale, &alarm);
    if (msg && f.warnSize) drawText(f.warnX * 0.25f, f.warnY * 0.25f, f.warnSize * 0.25f, 1, msg, alarm ? f.pal.alarm : f.pal.warning);
    if (f.statusR) {
        uint16_t c = S.sim ? f.pal.sim : stale ? f.pal.lost : f.pal.ok;
        fillCircle(surf, f.statusX * 0.25f, f.statusY * 0.25f, f.statusR * 0.25f, c);
        if (S.sim) drawText(f.statusX * 0.25f, f.statusY * 0.25f - f.statusR * 0.65f, fmaxf(f.statusR * 0.4f, 10.0f), 1, "SIM", c);
    }
}

static const char* const MENU[] = {"THEME", "UNITS", "GAUGE SET", "SOURCE", "SCENARIO", "BRIGHTNESS", "TOUCH LOCK", "SWEEP", "EXIT"};
static const uint8_t N_MENU = sizeof(MENU) / sizeof(MENU[0]);

static void menuValue(uint8_t item, char* buf, size_t len) {
    switch (item) {
        case 0: snprintf(buf, len, "%s", THEME_NAMES[themeIdx()]); break;
        case 1: snprintf(buf, len, "%s", UNITSET_IDS[unitIdx()]); break;
        case 2: snprintf(buf, len, "%s %s", slot().profile, slot().slot); break;
        case 3: snprintf(buf, len, "%s", S.sim ? "SIMULATED" : "LIVE"); break;
        case 4: snprintf(buf, len, "%s", SCENARIOS[S.scenario].name); break;
        case 5: snprintf(buf, len, "%u%%", (unsigned)(S.brightness * 100 / 255)); break;
        case 6: snprintf(buf, len, "%s", S.locked ? "ON" : "OFF"); break;
        case 7: snprintf(buf, len, "%s", S.sweep ? "ON" : "OFF"); break;
        default: snprintf(buf, len, "hold to exit"); break;
    }
}

static void renderMenu() {
    memset(frame, 0, (size_t)WIDTH * HEIGHT * 2);
    bgFace = nullptr;
    const float cx = WIDTH / 2.0f;
    drawText(cx, HEIGHT * 0.20f, 26, 1, "SETTINGS", 0xFFFF);
    drawText(cx, HEIGHT * 0.30f, 18, 1, "Configure only when parked", 0xFD20);
    drawText(cx, HEIGHT * 0.45f, 30, 1, MENU[menuItem], 0x07FF);
    char v[48];
    menuValue(menuItem, v, sizeof v);
    // long values (profile ids) are shown smaller
    drawText(cx, HEIGHT * 0.58f, strlen(v) > 16 ? 16 : 26, 1, v, 0xFFFF);
    drawText(cx, HEIGHT * 0.74f, 16, 1, "tap: change  swipe: item", 0x8410);
    drawText(cx, HEIGHT * 0.80f, 16, 1, "hold: save and exit", 0x8410);
}

static void menuChange(uint8_t item) {
    switch (item) {
        case 0: S.theme = (themeIdx() + 1) % N_THEMES; break;
        case 1: S.unitset = (unitIdx() + 1) % N_UNITSETS; break;
        case 2: S.slot = (S.slot + 1) % N_SLOTS; S.page = 0; S.theme = 255; S.unitset = 255; break;
        case 3: S.sim = !S.sim; break;
        case 4: S.scenario = (S.scenario + 1) % N_SCENARIOS; break;
        case 5: S.brightness = S.brightness >= 224 ? 32 : S.brightness + 32; panel->setBrightness(S.brightness); break;
        case 6: S.locked = !S.locked; break;
        case 7: S.sweep = !S.sweep; break;
        default: break;
    }
}

static void onGesture(sg::Gesture g) {
    if (g == G_NONE) return;
    if (menuOpen) {
        if (g == G_LONG_PRESS) { menuOpen = false; saveSettings(); }
        else if (g == G_TAP) { if (menuItem == N_MENU - 1) { menuOpen = false; saveSettings(); } else menuChange(menuItem); }
        else if (g == G_SWIPE_LEFT || g == G_SWIPE_UP) menuItem = (menuItem + 1) % N_MENU;
        else if (g == G_SWIPE_RIGHT || g == G_SWIPE_DOWN) menuItem = (menuItem + N_MENU - 1) % N_MENU;
        return;
    }
    if (g == G_LONG_PRESS) { menuOpen = true; menuItem = 0; return; }
    if (S.locked) return;
    const uint8_t n = slot().nGauges;
    switch (g) {
        case G_TAP: case G_SWIPE_LEFT: S.page = (S.page + 1) % n; break;
        case G_SWIPE_RIGHT: S.page = (S.page + n - 1) % n; break;
        case G_DOUBLE_TAP: S.digital = !S.digital; break;
        case G_SWIPE_UP: S.brightness = S.brightness > 223 ? 255 : S.brightness + 32; panel->setBrightness(S.brightness); break;
        case G_SWIPE_DOWN: S.brightness = S.brightness < 48 ? 16 : S.brightness - 32; panel->setBrightness(S.brightness); break;
        default: break;
    }
}

// ---------------------------------------------------------------- console ----
static void printStatus() {
    const Face& f = currentFace();
    Serial.printf("OMOBD Smart Gauge %s on %s\n", SG_FW_VERSION, SG_BOARD_NAME);
    Serial.printf("id OMOBD-%s  profile %s  gauge %s  theme %s  units %s\n", slot().slot, slot().profile, f.gauge, THEME_IDS[themeIdx()], UNITSET_IDS[unitIdx()]);
    Serial.printf("source %s  wifi '%s' %s  host %s  seq %lu  errors %lu  stale %s\n", S.sim ? "SIM" : "LIVE", S.ssid,
                  WiFi.status() == WL_CONNECTED ? "connected" : "not connected", S.host, (unsigned long)netSeq,
                  (unsigned long)netErrors, ctrlLink.stale(millis(), slot().staleMs) ? "yes" : "no");
    Serial.printf("touch %s  heap %u  psram %u  reset reason %d\n", touchOk ? "ok" : "NOT FOUND", (unsigned)ESP.getFreeHeap(),
                  (unsigned)ESP.getFreePsram(), (int)esp_reset_reason());
}

static void console() {
    static char line[128];
    static size_t n = 0;
    while (Serial.available()) {
        char c = Serial.read();
        if (c != '\n' && c != '\r') { if (n < sizeof line - 1) line[n++] = c; continue; }
        if (!n) continue;
        line[n] = 0; n = 0;
        char a[66] = "", b[66] = "";
        char cmd[16] = "";
        sscanf(line, "%15s %65s %65s", cmd, a, b);
        if (!strcmp(cmd, "wifi")) { strlcpy(S.ssid, a, sizeof S.ssid); strlcpy(S.pass, b, sizeof S.pass); saveSettings(); WiFi.disconnect(); Serial.println("ok: wifi saved"); }
        else if (!strcmp(cmd, "host")) { strlcpy(S.host, a, sizeof S.host); saveSettings(); Serial.println("ok"); }
        else if (!strcmp(cmd, "slot")) { S.slot = atoi(a) % N_SLOTS; S.page = 0; S.theme = S.unitset = 255; saveSettings(); printStatus(); }
        else if (!strcmp(cmd, "slots")) { for (uint16_t i = 0; i < N_SLOTS; i++) Serial.printf("%2u %s %s\n", i, SLOTS[i].profile, SLOTS[i].slot); }
        else if (!strcmp(cmd, "sim")) { S.sim = !strcmp(a, "on"); saveSettings(); Serial.println(S.sim ? "ok: SIMULATED data" : "ok: live data"); }
        else if (!strcmp(cmd, "time")) { int h, m; if (sscanf(a, "%d:%d", &h, &m) == 2) { clockOffsetS = h * 3600 + m * 60 - (int32_t)(millis() / 1000); Serial.println("ok (kept until restart)"); } }
        else if (!strcmp(cmd, "status")) printStatus();
        else if (!strcmp(cmd, "factory")) { prefs.begin("omobd-gauge", false); prefs.clear(); prefs.end(); Serial.println("settings cleared, restarting"); delay(100); ESP.restart(); }
        else Serial.println("commands: status | wifi <ssid> <pass> | host <ip> | slots | slot <n> | sim on|off | time HH:MM | factory");
    }
}

// ------------------------------------------------------------------ setup ----
void setup() {
    Serial.begin(115200);
    mtx = xSemaphoreCreateMutex();
    loadSettings();

    bus = new Arduino_ESP32QSPI(LCD_CS, LCD_SCLK, LCD_SDIO0, LCD_SDIO1, LCD_SDIO2, LCD_SDIO3);
    panel = new Arduino_CO5300(bus, LCD_RESET, 0, LCD_WIDTH, LCD_HEIGHT, LCD_COL_OFFSET, 0, 0, 0);
    canvas = new Arduino_Canvas(WIDTH, HEIGHT, panel);
    if (!canvas->begin()) Serial.println("display init FAILED");
    frame = canvas->getFramebuffer();
    bg = (uint16_t*)heap_caps_malloc((size_t)WIDTH * HEIGHT * 2, MALLOC_CAP_SPIRAM);
    if (!frame || !bg) { Serial.println("frame buffer allocation FAILED (PSRAM?)"); for (;;) delay(1000); }
    surf = {frame, WIDTH, HEIGHT};
    panel->setBrightness(S.brightness);

    // splash: identity and version, drawn while the network starts
    memset(frame, 0, (size_t)WIDTH * HEIGHT * 2);
    drawText(WIDTH / 2, HEIGHT * 0.42f, 44, 1, "OMOBD", 0x07FF);
    char id[24];
    snprintf(id, sizeof id, "OMOBD-%s", slot().slot);
    drawText(WIDTH / 2, HEIGHT * 0.56f, 22, 1, id, 0xFFFF);
    drawText(WIDTH / 2, HEIGHT * 0.65f, 16, 1, SG_FW_VERSION, 0x8410);
    panel->draw16bitRGBBitmap(0, 0, frame, WIDTH, HEIGHT);

    Wire.begin(IIC_SDA, IIC_SCL);
    touch.setPins(TP_RESET, TP_INT);
    touchOk = touch.begin(Wire, TP_ADDR, IIC_SDA, IIC_SCL);
    if (touchOk) { touch.setMaxCoordinates(LCD_WIDTH, LCD_HEIGHT); touch.setMirrorXY(true, true); }
    GestureConfig gc;
    gc.swipeMinPx = WIDTH / 5;
    gc.slopPx = WIDTH / 25;
    gestures.configure(gc);

    WiFi.mode(WIFI_STA);
    WiFi.setAutoReconnect(true);
    if (S.ssid[0]) WiFi.begin(S.ssid, S.pass);
    wantFace = &currentFace();
    xTaskCreatePinnedToCore(netTask, "net", 8192, nullptr, 1, nullptr, 0);
    enableLoopWDT();
    printStatus();
    delay(400);
}

// ------------------------------------------------------------------- loop ----
void loop() {
    static uint32_t last = millis(), bootMs = millis();
    uint32_t now = millis();
    float dt = (now - last) / 1000.0f;
    last = now;
    console();

    if (touchOk) {
        const TouchPoints& tp = touch.getTouchPoints();
        bool down = tp.hasPoints();
        onGesture(gestures.update(now, down, down ? tp.getPoint(0).x : 0, down ? tp.getPoint(0).y : 0));
    }

    if (menuOpen) {
        renderMenu();
    } else {
        const Face& f = currentFace();
        wantFace = &f;
        Reading r[4];
        bool stale;
        if (S.sim) {
            bool online = simulate(SCENARIOS[S.scenario], now / 1000.0f, f.bindings, f.nBindings, r);
            if (online) ctrlLink.ok(now);
            stale = !online;
        } else {
            xSemaphoreTake(mtx, portMAX_DELAY);
            bool mine = netFace == &f;
            if (mine) memcpy(r, netReadings, sizeof r);
            stale = !mine || ctrlLink.stale(now, slot().staleMs);
            xSemaphoreGive(mtx);
        }
        if (clockOffsetS >= 0) {
            uint32_t s = (uint32_t)(clockOffsetS + now / 1000) % 86400;
            clockReadings(s / 3600, (s / 60) % 60, s % 60, f.bindings, f.nBindings, r);
        } else {
            clockReadings(-1, 0, 0, f.bindings, f.nBindings, r);
        }
        // a clock face does not depend on the controller link
        bool clockOnly = f.nBindings == 1 && f.bindings[0].isClock;
        float sweepT = (S.sweep && now - bootMs < 900) ? (now - bootMs) / 900.0f : -1.0f;
        renderGauge(f, r, stale && !clockOnly, dt, sweepT);
    }

    // AMOLED burn-in mitigation: shift the whole image by a pixel every 3 minutes
    if (now - lastShiftMs > 180000) {
        lastShiftMs = now;
        static const int8_t offs[4][2] = {{0, 0}, {1, 0}, {1, 1}, {0, 1}};
        static uint8_t k = 0;
        k = (k + 1) & 3;
        shiftX = offs[k][0]; shiftY = offs[k][1];
    }
    panel->draw16bitRGBBitmap(shiftX, shiftY, frame, WIDTH, HEIGHT);
}
