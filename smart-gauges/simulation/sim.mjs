// Deterministic simulated telemetry shaped like OMOBD's GET /api/live.
// Same scenarios drive the designer, the tests and the firmware SIM mode
// (tools/build-assets.mjs compiles them into the firmware header).

export function interp(track, t) {
  if (!track || !track.length) return null;
  if (t <= track[0][0]) return track[0][1];
  for (let i = 1; i < track.length; i++) {
    const [t1, v1] = track[i], [t0, v0] = track[i - 1];
    if (t <= t1) {
      if (v0 === null || v1 === null) return null;
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return track[track.length - 1][1];
}

const inWindow = (list, key, t) => (list || []).find((f) => f.key === key && t >= f.from && t < f.to);

/** Live document at time t (seconds, looped) or null while the link is "down". */
export function liveAt(scenario, tAbs, seq = 0) {
  const t = ((tAbs % scenario.duration) + scenario.duration) % scenario.duration;
  if ((scenario.offline || []).some(([a, b]) => t >= a && t < b)) return null;
  const channels = [], derived = {};
  for (const [key, track] of Object.entries(scenario.tracks)) {
    let v = interp(track, t);
    if (key.startsWith("derived.")) {
      const name = key.slice(8);
      derived[name] = name === "engineHours" ? { hours: v, src: "calculated" } : { bar: v, src: "calculated" };
      continue;
    }
    const fault = inWindow(scenario.faults, key, t);
    const sev = inWindow(scenario.severity, key, t);
    const health = fault ? fault.health : v === null ? "no_reading" : "ok";
    channels.push({ key, base: health === "ok" ? v : null, value: health === "ok" ? v : null, health, severity: sev ? sev.severity : 0, src: "simulated" });
  }
  return { seq, uptimeMs: Math.round(tAbs * 1000), mode: "SIM", simulated: true, channels, derived };
}
