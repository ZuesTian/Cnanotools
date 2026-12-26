import test from "node:test";
import assert from "node:assert/strict";
import { buildRequest, getImageTransform, getScale, imageToViewportPoint, viewportToImagePoint } from "../vision/core.mjs";
import { evidenceText, measure, stats } from "../vision/measure.mjs";

const point = (x, y = 0) => ({ x, y });
const line = (distance) => [point(0), point(distance)];
const rightAngle = [point(7, 12), point(10, 12), point(10, 16)];

test("measurement types are explicit and a single extreme reading is preserved", () => {
  assert.throws(() => measure("constructor",line(2)));
  for (const perPixel of [Number.MIN_VALUE,Number.MAX_VALUE]) {
    const r = measure("length",line(1),{unit:"nm",perPixel});
    assert.equal(stats([r])[0].median,perPixel);
    assert.doesNotMatch(evidenceText([r]),/Infinity|NaN/);
  }
});

test("a 3–4–5 path measures the polyline, not the chord, in original pixels", () => {
  const expected = {
    kind: "length", px: 7, value: 7, unit: "px", chord_px: 5,
    tortuosity: 1.4, review: false,
  };
  assert.deepEqual(measure("length", rightAngle), expected);
  assert.deepEqual(measure("length", [...rightAngle].reverse()), expected);
  const loop = measure("length", [...rightAngle, rightAngle[0]]);
  assert.equal(loop.value, 12);
  assert.equal(loop.chord_px, 0);
  assert.equal(loop.tortuosity, null);
});

test("zoom and pan preserve path geometry, while recalibration changes only its physical units", () => {
  const size = { width: 2048, height: 1024 };
  const viewport = { width: 812, height: 640 };
  const before = structuredClone(rightAngle);
  for (const zoom of [0.125, 1, 16]) {
    const transform = getImageTransform(viewport, size, zoom, point(-62, 19));
    const points = rightAngle.map(p => viewportToImagePoint(imageToViewportPoint(p, transform), transform, size));
    const nm = measure("length", points, getScale(100, 500, "nm"));
    const um = measure("length", points, getScale(100, 0.5, "µm"));
    assert.equal(nm.unit, "nm");
    assert.equal(um.unit, "µm");
    assert.equal(nm.value, 35);
    assert.equal(um.value * 1000, nm.value);
    assert.equal(nm.tortuosity, um.tortuosity);
    assert.equal(nm.px, 7);
    assert.equal(um.chord_px, 5);
  }
  assert.deepEqual(rightAngle, before);
});

test("width review depends on the original 4 px threshold, independent of scale", () => {
  const narrow = measure("width", line(3.99), getScale(1, 100, "nm"));
  const resolved = measure("width", line(4), getScale(100, 1, "µm"));
  assert.equal(narrow.review, true);
  assert.equal(narrow.tortuosity, null);
  assert.equal(resolved.review, false);
  assert.equal(resolved.value, 0.04);
  assert.equal(measure("length", line(1)).review, false);
  assert.throws(() => measure("width", rightAngle));
  assert.throws(() => measure("area", line(10)));
});

test("malformed paths, subpixel steps and overflowing or nonpositive scales fail closed", () => {
  for (const points of [[], [point(1)], line(0), line(0.999), line(NaN), line(Infinity),
    [point(0), point(2), point(2.001)], [point(0), point(Number.MAX_VALUE), point(0)]]) {
    assert.throws(() => measure("length", points));
  }
  for (const perPixel of [0, -2, NaN, Infinity, Number.MAX_VALUE]) {
    assert.throws(() => measure("width", line(2), { perPixel, unit: "nm" }));
  }
  assert.equal(measure("width", line(1)).px, 1);
});

test("independent odd/even medians, ranges and review counts leave input order unchanged", () => {
  const rows = [
    measure("width", line(2)), measure("length", line(12)),
    measure("width", line(10)), measure("length", line(2)),
    measure("width", line(3)), measure("length", line(6)),
    measure("length", line(4)),
  ];
  const before = structuredClone(rows);
  assert.deepEqual(stats([]), []);
  assert.deepEqual(stats(rows), [
    {kind:"length", n:4, unit:"px", min:2, max:12, median:5, review:0},
    {kind:"width", n:3, unit:"px", min:2, max:10, median:3, review:2},
  ]);
  assert.deepEqual(rows, before);
  const huge = measure("length", line(1), {perPixel:1e308, unit:"nm"});
  assert.equal(stats([huge, huge])[0].median, 1e308);
});

test("the request carries the optional summary without coordinates, record identifiers or overlay data", () => {
  const scale = getScale(10, 20, "nm");
  const path = [point(12983, 36), point(12986, 40)];
  const rows = [
    {...measure("length", path, scale), points:path, id:"private-row-7"},
    measure("width", line(3), scale),
  ];
  const input = {image:{width:16000, height:128, dataUrl:"data:image/png;base64,bm90"}, scale,
    imageType:"TEM", question:"检查这些测量", history:[]};
  const summary = evidenceText(rows);
  assert.equal(evidenceText([]), "");
  assert.match(summary, /投影长度 1 条.*10 nm/);
  assert.match(summary, /表观宽度 1 条.*6 nm/);
  assert.match(summary, /1 条不足 4 px/);
  assert.match(summary, /不能推断总体/);
  assert.doesNotMatch(summary, /12983|12986|private-row-7|data:image/);
  const noShare = buildRequest(input);
  const shared = buildRequest({...input, evidence:summary});
  const source = noShare.messages[0].content, withEvidence = shared.messages[0].content;
  assert.doesNotMatch(source[0].text, /人工测量|投影长度/);
  assert.equal(withEvidence[0].text, source[0].text + summary);
  assert.equal(withEvidence.length, 2);
  assert.deepEqual(withEvidence[1], source[1]);
  assert.deepEqual(shared.messages.slice(1), noShare.messages.slice(1));
  assert.match(evidenceText([measure("width", line(5))]), /中位 5 px/);
});
