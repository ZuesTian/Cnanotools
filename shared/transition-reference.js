// Weisman & Bachilo, Nano Lett. 3 (2003), eqs. 1a–2b. DOI 10.1021/nl034428i
// Forward calculation for a known index. Never use this as a chirality assignment.
(() => {
  "use strict";
  const hc = 1239.841984332;  // eV nm

  function predict(n, m) {
    if (![n, m].every(Number.isInteger) || m < 0 || n < 1 || n < m) {
      throw new Error("请输入整数，且 n ≥ m ≥ 0、n > 0。");
    }
    const family = (n - m) % 3;
    if (family === 0) throw new Error("该手性属于金属族，水相半导体管经验式不适用。");
    const d = 0.144 * Math.sqrt(3 * (n*n + n*m + m*m)) / Math.PI;
    const angle = Math.atan2(Math.sqrt(3) * m, 2*n + m);
    const degrees = angle * 180 / Math.PI;
    if (d < 0.62 || d > 1.41 || degrees < 3 || degrees > 28) {
      throw new Error("超出本文选用的经验范围（直径 0.62–1.41 nm，手性角 3°–28°），不外推。");
    }
    const c = Math.cos(3 * angle);
    const emission = 1e7 / (157.5 + 1066.9*d) + (family === 1 ?
      -771 * c**1.374 / d**2.272 : 347 * c**0.886 / d**2.129);
    const absorption = 1e7 / (145.6 + 575.7*d) + (family === 1 ?
      1326 * c**0.828 / d**1.809 : -1421 * c**1.110 / d**2.497);
    // The published E11 equation is for emission. The paper gives an approximate
    // +4 meV absorption correction. E22 is already an absorption transition.
    const toBand = (label, eV) => ({ label, eV, nm: hc / eV });
    return {
      d, degrees, family, emission, absorption,
      bands: [toBand("S₁₁", emission * hc / 1e7 + 0.004), toBand("S₂₂", absorption * hc / 1e7)]
    };
  }

  function opticalComparison(nm, spectrum) {
    if (!spectrum || ![spectrum.lo, spectrum.hi].every(Number.isFinite)) return "尚无峰分析结果";
    if (nm < spectrum.lo || nm > spectrum.hi) return "分析范围未覆盖";
    if (spectrum.analyzed === false) return "原谱已覆盖，尚未拟合";
    if (spectrum.reviewOnly) return "拟合待复核，暂停匹配";
    const peaks = spectrum.peaks.filter(p => Number.isFinite(p) && p >= spectrum.lo && p <= spectrum.hi);
    if (!peaks.length) return "范围内未检出峰";
    const nearest = peaks.reduce((a, b) => Math.abs(a - nm) <= Math.abs(b - nm) ? a : b);
    return "最近峰 " + nearest.toFixed(1) + " nm";
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { predict, opticalComparison };
  if (typeof document === "undefined") return;
  const host = document.getElementById("transitionReference");
  if (!host) return;
  const raman = document.documentElement.dataset.usageTool === "raman";
  host.innerHTML = `
    <details class="sds-ref">
      <summary>已知手性查跃迁 <span>水相 SDS · 半导体管</span></summary>
      <div class="sds-indices">
        <label>n <input type="number" min="1" max="21" value="6" step="1" data-index="n"></label>
        <label>m <input type="number" min="0" max="21" value="5" step="1" data-index="m"></label>
        <span data-geometry></span>
      </div>
      <div class="sds-prediction" role="status"></div>
      <p>仅供已知 (n,m) 核对。S₁₁ 吸收能按发射预测值加约 4 meV，S₂₂ 为吸收预测值。管束、溶剂和包覆剂可能改变峰位。<span data-caution></span>
        <a href="https://doi.org/10.1021/nl034428i" target="_blank" rel="noopener noreferrer">Weisman &amp; Bachilo (2003) ↗</a>
      </p>
    </details>`;
  const q = selector => host.querySelector(selector);
  const result = q(".sds-prediction");
  const laser = raman && document.getElementById("laserNm");
  q("[data-caution]").textContent = raman ?
    "ΔE 为入射光能量减去预测跃迁能量。此参考独立于上方简化表，不参与分类。" :
    "最近峰仅按波长距离列出，不能据此指认手性或判断位移。";
  let measurements = [];

  function render() {
    if (!q("details").open) return;
    const message = q("[data-geometry]");
    result.replaceChildren();
    let value;
    try {
      value = predict(q('[data-index="n"]').valueAsNumber, q('[data-index="m"]').valueAsNumber);
    } catch (error) {
      message.textContent = error.message;
      message.classList.add("sds-error");
      return;
    }
    message.classList.remove("sds-error");
    message.textContent = value.d.toFixed(3) + " nm  ·  " + value.degrees.toFixed(1) + "°  ·  mod " + value.family;
    if (raman && measurements.length) {
      const nearest = measurements.reduce((a,b) => Math.abs(a - value.d) <= Math.abs(b - value.d) ? a : b);
      message.textContent += "  ·  最近 RBM 估算管径 " + nearest.toFixed(3) + " nm";
    }
    for (const band of value.bands) {
      const item = document.createElement("div");
      const title = document.createElement("b");
      title.textContent = band.label + "  ≈  " + band.nm.toFixed(0) + " nm  ·  " + band.eV.toFixed(3) + " eV";
      const comparison = document.createElement("span");
      if (raman) {
        const nm = Number(laser?.value);
        const delta = (hc / nm - band.eV) * 1000;
        comparison.textContent = nm > 0 && laser?.validity.valid ?
          "ΔE " + (delta > 0 ? "+" : "") + delta.toFixed(0) + " meV" : "请核对激光波长";
      } else {
        comparison.textContent = opticalComparison(band.nm, globalThis.uvPeakSnapshot?.());
      }
      item.append(title, comparison);
      result.append(item);
    }
  }
  q("details").addEventListener("toggle", render);
  host.addEventListener("input", render);
  if (raman) {
    laser?.addEventListener("input", () => { measurements = []; render(); });
    laser?.addEventListener("change", render);
    document.addEventListener("raman-result", event => {
      measurements = (event.detail?.chirality || []).map(p => p.diameter).filter(d => Number.isFinite(d) && d > 0);
      render();
    });
  } else {
    document.addEventListener("uv-peaks-changed", render);
  }
})();
