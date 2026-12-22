// Moves the three gauges at the top of the page. They are drawn by the Smart
// Gauge engine and driven by the simulated drive the designer uses. The
// pictures already in the page stay if anything here fails to load.
import * as E from "./smart-gauges/engine/gauge-engine.mjs";
import { liveAt } from "./smart-gauges/simulation/sim.mjs";

const SPEED = 4;        // the two-minute drive plays in 30 seconds
const START = 55;       // the moment the still pictures show
const EASE = 0.25;      // seconds a needle takes to catch up, roughly
const FRAME = 1000 / 30;

const get = async (path) => {
  const r = await fetch(`./smart-gauges/${path}.json`);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
};

const row = document.querySelector(".dials div");
const button = document.getElementById("motion");
const images = [...row.querySelectorAll("img")];

const [master, hardware, catalog, simulation, ...themes] = await Promise.all(
  ["design/master", "hardware/displays", "gauges/gauges", "simulation/scenarios", ...images.map((i) => `themes/${i.dataset.theme}`)].map(get));
const display = hardware.displays.find((d) => d.id === "esp32s3_amoled_175");
const scenario = simulation.scenarios.find((s) => s.id === "warmup_drive");
const units = { temperature: "C", pressure: "bar", speed: "km/h" };

const dials = images.map((img, i) => {
  const layout = E.layoutGauge({ master, display, gauge: E.resolveGauge(catalog, img.dataset.gauge), theme: themes[i], catalog, units });
  const box = document.createElement("span");
  box.className = "dial";
  box.setAttribute("role", "img");
  box.setAttribute("aria-label", img.alt);
  return { layout, theme: themes[i], box, shown: [], uid: `home${i}` };
});

function draw(time, elapsed) {
  const live = liveAt(scenario, time);
  const follow = elapsed ? 1 - Math.exp(-elapsed / EASE) : 1;
  for (const d of dials) {
    const parts = d.layout.bindings.map((binding, i) => {
      const state = E.bindingState(binding, live);
      const from = d.shown[i];
      if (typeof state.value === "number" && typeof from === "number") state.value = from + (state.value - from) * follow;
      d.shown[i] = state.value;
      return state;
    });
    d.box.innerHTML = E.renderSVG(d.layout, d.theme, { parts, stale: false, connected: true, simulated: true, uid: d.uid });
    d.box.firstElementChild.setAttribute("aria-hidden", "true");
  }
}

let time = START, last = 0, request = 0, visible = true;
let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;

function tick(now) {
  request = requestAnimationFrame(tick);
  if (now - last < FRAME - 2) return;
  const elapsed = last ? Math.min((now - last) / 1000, 0.1) : 0;
  last = now;
  time += elapsed * SPEED;
  draw(time, elapsed);
}

function update() {
  button.textContent = playing ? "Pause gauges" : "Play gauges";
  const run = playing && visible;
  if (run && !request) { last = 0; request = requestAnimationFrame(tick); }
  if (!run && request) { cancelAnimationFrame(request); request = 0; }
}

draw(time, 0);
images.forEach((img, i) => img.replaceWith(dials[i].box));
button.addEventListener("click", () => { playing = !playing; update(); });
button.hidden = false;
new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(row);
update();
