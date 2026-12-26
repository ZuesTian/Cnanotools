"use strict";

const services = {
  vision: "https://cnt-vision.47.236.76.214.nip.io/health",
  opt: "https://opt-cnt.47.236.76.214.nip.io/health",
  tem: "https://tem-cnt.47.236.76.214.nip.io/health",
  sem: "https://sem.47.236.76.214.nip.io/health",
  grain: "https://grain-peak.47.236.76.214.nip.io/health",
  uv: "https://uv-spectrum.47.236.76.214.nip.io/health",
  raman: "https://raman.47.236.76.214.nip.io/health",
  xrd: "https://cnt-xrd.47.236.76.214.nip.io/health",
  bet: "https://47.236.76.214.nip.io/health",
  production: "https://cnt-analysis.47.236.76.214.nip.io/health",
  furnace: "https://sim-db.47.236.76.214.nip.io/health",
};

const staticServices = new Set(["uv", "xrd", "furnace"]);

function healthy(key, body) {
  if (key === "tem") return body?.data?.status === "ok" && body.data.model?.loaded === true;
  if (key === "bet") {
    // SWCNT resistivity is deliberately unsupported in the current workbench.
    return body?.ok === true && ["mwcnt_bet", "swcnt_bet", "mwcnt_resistivity"]
      .every(id => body.model_status?.[id]?.status === "ready");
  }
  return body?.status === "ok";
}

async function probe(url, key) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { mode: "cors", cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal });
    if (!response.ok) return "offline";
    if (!response.headers.get("content-type")?.includes("application/json")) return "offline";
    const body = await response.json().catch(() => null);
    if (controller.signal.aborted) return "timeout";
    return healthy(key, body) ? "online" : "offline";
  } catch {
    // A CORS-blocked response is not evidence that a service is offline.
    return controller.signal.aborted ? "timeout" : "unknown";
  } finally { window.clearTimeout(timer); }
}

async function checkServices() {
  const button = document.getElementById("refreshServices");
  if (button.disabled) return;
  button.disabled = true;
  document.getElementById("serviceSummary").textContent = "正在检查接口响应";
  const entries = Object.entries(services);
  const labels = { checking: "检查中", online: "接口正常", offline: "检查异常", unknown: "待核验", timeout: "检查超时" };
  try {
    const results = await Promise.all(entries.map(async ([key, url]) => {
      const pill = document.querySelector(`[data-service="${key}"] .status-pill`);
      const update = state => {
        pill.className = `status-pill ${state === "timeout" ? "unknown" : state}`;
        pill.querySelector("b").textContent = state === "online" && staticServices.has(key) ? "静态站点" : labels[state];
      };
      update("checking");
      const state = await probe(url, key);
      update(state);
      return state;
    }));
    const online = results.filter(state => state === "online").length;
    const errors = results.filter(state => state === "offline").length;
    document.getElementById("serviceSummary").textContent =
      `${online} / ${entries.length} 项检查通过` + (errors ? ` · ${errors} 项异常` : "") +
      (online + errors < entries.length ? ` · ${entries.length - online - errors} 项待核验` : "");
  } finally {
    button.disabled = false;
  }
}

document.getElementById("refreshServices").addEventListener("click", checkServices);
checkServices();

document.getElementById("tool-mode").addEventListener("change", event => {
  const mode = event.target.value;
  for (const card of document.querySelectorAll("[data-service]")) {
    card.hidden = Boolean(mode && mode !== card.dataset.mode);
  }
  for (const section of document.querySelectorAll("section:has([data-service])")) {
    section.hidden = !section.querySelector("[data-service]:not([hidden])");
  }
});
