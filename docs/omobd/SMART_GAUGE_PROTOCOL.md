# Smart gauge protocol

How a smart gauge gets its data. The OMOBD controller stays the single
source of engine telemetry; gauges are display clients and never need their
own engine sensors.

## Phase 1 (implemented): poll the existing HTTP API

```mermaid
sequenceDiagram
  participant G as Smart gauge (Wi-Fi station)
  participant C as OMOBD controller (access point)
  loop every pollMs (profile, default 500 ms)
    G->>C: GET /api/live
    C-->>G: {"seq", "channels":[{key, base, health, severity}], "derived":{...}}
    Note over G: convert base → display units<br>mark stale after staleMs (2 s)
  end
```

- **No controller changes.** The gauge reads the same [`/api/live`](WEB_DASHBOARD.md#apilive)
  the dashboard uses, so it is backward compatible with every OMOBD build that has the dashboard.
- **Identifiers:** a gauge definition names a channel `key` (preOBD application
  name such as `OIL_PRESSURE`, `EGT`, `COOLANT_TEMP`) or a derived value
  (`derived.boost`, `derived.vacuum`, `derived.engineHours`) plus the field to read
  (`base` for channels, `bar`/`hours` for derived). The full mapping is in
  [Smart Gauges](../hardware/SMART_GAUGES.md#supported-measurements).
- **Units:** the gauge uses `base` (°C, bar, V, rpm, %) and converts with the
  same factors as preOBD's units registry, so a gauge and the dashboard agree.
  The factors are written into the firmware by the asset generator from the
  one table in `engine/gauge-engine.mjs`.
- **Health and alarms:** `health` and `severity` are shown as sent. A gauge has no thresholds of its own.
- **Staleness:** no successful poll for `staleMs` → **NO DATA**, needle greyed at
  the stop. A gauge never shows an old value as current.
- **Malformed or missing data:** a document that doesn't parse, or has no
  `channels`, is ignored (the previous values age into NO DATA); a key that isn't
  in the document shows **NOT FITTED**; an `ok` channel without a number shows **NO SIGNAL**.
- **Reconnect:** the gauge retries Wi-Fi every 5 s and resumes polling on its own.
- **A failed gauge can't hurt the controller:** it only makes GET requests; the controller's
  alarms, logging and outputs don't depend on any gauge.
- **Identity:** each gauge position is `OMOBD-G01` … `OMOBD-G07` (profile slot), shown at start-up and on the USB console.

Gauge set-up today is over USB serial (`wifi <ssid> <password>`, `host <ip>`,
`slot <n>`; `status` prints the state). The controller's Wi-Fi password is the
one it prints on its own USB console.

## How many gauges

| Limit | Value | Source |
|---|---|---|
| Stations on the controller's access point | **4** | Arduino-ESP32 2.0.17 `WiFi.softAP(..., max_connection = 4)`; OMOBD calls it without that argument (`omobd_web.cpp`) |
| ESP-IDF maximum for a soft-AP | 10 | ESP-IDF documentation (not tested here) |

So **today**: a phone plus up to four gauges, or up to four gauges with no phone.
The YJ seven-display set and a phone need the controller to allow more
stations, which is a one-argument change in `omobd_web.cpp`, but it must be
measured first (heap per station, Wi-Fi + BLE coexistence). Not done yet.

### Load to measure before going past four

Each poll is one HTTP request handled by the controller's synchronous web
server between sensor reads. At 500 ms, seven gauges make 14 requests per
second. Measure on the bench, with 1, 3, 5 and 7 gauges (real or simulated clients):

| Metric | How |
|---|---|
| Controller loop time and sensor-read jitter | `SYSTEM` timing / added debug counter |
| Free heap and minimum free heap | `/api/status` |
| Response time of `/api/live` | client-side timing |
| Dropped or late responses | gauge `status` error counter |
| Reconnect time after a controller restart | stopwatch / log |
| Display synchronisation (spread of `seq` across gauges) | log `seq` on each gauge |

## Later phases (evaluated, not implemented)

If polling costs too much, the controller should **push one stream** instead of
answering N polls.

| Method | For | Against | Verdict |
|---|---|---|---|
| HTTP polling (current) | Exists, simple, stateless, backward compatible | N requests per period; synchronous server | Phase 1 |
| Server-Sent Events on `/api/stream` | One long-lived response per client; works in browsers too | Needs an async server or a careful loop; one socket per client | Candidate, for the dashboard and gauges together |
| WebSocket | Two-way | More code; same per-client cost as SSE | Only if gauges need to send things |
| UDP broadcast/multicast on the AP | One packet per period regardless of gauge count | Lossy (fine for live values with `seq`); no browser support | Strong candidate for 5–7 gauges |
| ESP-NOW | No AP association; low latency; one send to many | Same channel as the AP; ESP32-only; no phone access; pairing | Worth testing for wired-like reliability |
| Bluetooth LE | Already used for ELM327 emulation | Connection limits; coexistence with Wi-Fi | Not for multiple gauges |
| CAN bus | Robust automotive wiring; preOBD already speaks CAN | Needs transceivers in every gauge; wiring | Option for a wired "pro" build |
| RS-485 / wired serial | Robust, simple | Wiring, one more protocol | Option for wired builds |
| USB | Power + data in one cable | Host/device roles; cable length | Bench only |

Whatever replaces polling must carry the same fields (`key`, `base`, `health`,
`severity`, `seq`) so gauge firmware only swaps its transport.

## Centralised gauge management (planned)

A *Smart Gauges* page in the dashboard: discover gauges (by their `OMOBD-Gxx`
identity), identify one (flash its screen), assign measurements and themes,
set brightness and units, see link quality and firmware versions, back up and
restore gauge settings, apply one gauge's settings to several while keeping
per-gauge overrides. Changes would use the controller's existing password
(HTTP Basic, user `omobd`). Needs a gauge→controller registration message
first; not started.

## Browser designer and the live API

The [designer](SMART_GAUGE_RENDERING.md#designer) runs on simulated data. It can't
read a controller's `/api/live` from another origin because the controller
sends no CORS headers. Serving the designer from the controller (like the
dashboard), or adding a CORS header for GET, would fix that; neither is done.
