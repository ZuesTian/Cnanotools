import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const chart = vm.createContext({});
vm.runInContext(readFileSync(new URL("../shared/spectrum-chart.js", import.meta.url), "utf8"), chart);

test("spectrum numbers retain integer zeros and distinguish missing measurements from zero", () => {
  assert.equal(chart.nice(1400, 0), "1400");
  assert.equal(chart.nice(0), "0");
  assert.equal(chart.nice(10.0050), "10.005");
  assert.equal(chart.nice(null), "—");
  assert.equal(chart.nice(NaN), "—");
});

test("Raman ticks and selection coordinates survive a resize to a phone screen", () => {
  const range = { xMin: 1400, xMax: 1700, yMin: -0.1, yMax: 1 };
  for (const clientWidth of [260, 390, 768, 1300]) {
    const svg = { clientWidth, getAttribute() {}, setAttribute(name, value) { this[name] = value; } };
    const frame = chart.chartFrame(svg, range);
    const labels = chart.chartAxes(frame, "cm⁻¹");
    assert.match(labels, />1400<\/text>/);
    assert.match(labels, />1700<\/text>/);
    assert.equal(svg.viewBox, `0 0 ${frame.W} ${frame.H}`);
    assert.ok(Math.abs(frame.ux(frame.sx(1580.2)) - 1580.2) < 1e-8);
    assert.ok(Math.abs(frame.uy(frame.sy(0.04)) - 0.04) < 1e-8);
  }
});
