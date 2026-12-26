import test from "node:test";
import assert from "node:assert/strict";
import reference from "../shared/transition-reference.js";

test("empirical SDS calculation agrees with both families of Table 1 to rounding", () => {
  // Weisman & Bachilo, DOI 10.1021/nl034428i. Columns: E11 emission and E22 absorption in cm^-1.
  for (const [n, m, emission, absorption] of [[6,5,10244,17667],[6,4,11452,17312],
    [7,3,10083,19820],[9,7,7567,12610],[10,3,8006,15834],[11,3,8353,12617]]) {
    const ref = reference.predict(n, m);
    assert.ok(Math.abs(ref.emission - emission) < 1);
    assert.ok(Math.abs(ref.absorption - absorption) < 1);
    assert.ok(Math.abs(ref.bands[0].eV - ref.emission * 1.239841984332e-4 - .004) < 1e-12);
    assert.ok(Math.abs(ref.bands[1].nm - 1e7/ref.absorption) < 1e-9);
  }
});

test("metallic, out-of-range and invalid indices do not return resonances", () => {
  for (const args of [[6,6],[10,1],[10,0],[4,3],[25,24],[2,4],[6,4.2],[NaN,5]]) {
    assert.throws(() => reference.predict(...args));
  }
});

test("distinguish wavelength coverage, no fit and fitted peaks", () => {
  const compare = reference.opticalComparison;
  const spectrum = {lo:400, hi:1400, peaks:[200, 570, 1005]};
  assert.match(compare(1520, spectrum), /未覆盖/);
  assert.match(compare(566, {...spectrum, analyzed:false}), /尚未拟合/);
  assert.match(compare(566, {...spectrum, reviewOnly:true}), /待复核/);
  assert.match(compare(566, {...spectrum, peaks:[]}), /未检出/);
  assert.equal(compare(566, spectrum), "最近峰 570.0 nm");
});
