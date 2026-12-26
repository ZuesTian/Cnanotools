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
  document.getElementById("compactSummary").textContent = "检查中";
  const health = document.querySelector(".health");
  health.dataset.level = "checking";
  const entries = Object.entries(services);
  const labels = { checking: "检查中", online: "接口正常", offline: "检查异常", unknown: "待核验", timeout: "检查超时" };
  try {
    const results = await Promise.all(entries.map(async ([key, url]) => {
      const pill = document.querySelector(`[data-service="${key}"] .status-pill`);
      const indicator = document.getElementById("health-" + key);
      const update = state => {
        pill.className = `status-pill ${state === "timeout" ? "unknown" : state}`;
        pill.querySelector("b").textContent = state === "online" && staticServices.has(key) ? "静态站点" : labels[state];
        indicator.textContent = pill.querySelector("b").textContent;
        indicator.className = state;
      };
      update("checking");
      const state = await probe(url, key);
      update(state);
      return state;
    }));
    const online = results.filter(state => state === "online").length;
    health.dataset.level = online === entries.length ? "normal" : "warning";
    const errors = results.filter(state => state === "offline").length;
    document.getElementById("compactSummary").textContent = `${online} / ${entries.length} 通过`;
    document.getElementById("serviceSummary").textContent =
      `${online} / ${entries.length} 项检查通过` + (errors ? ` · ${errors} 项异常` : "") +
      (online + errors < entries.length ? ` · ${entries.length - online - errors} 项待核验` : "");
  } finally {
    button.disabled = false;
  }
}

function readPreference(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function savePreference(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { document.getElementById("savedNote").textContent = "浏览器存储不可用，设置仅在当前页面生效。"; }
}

function searchKey(text) {
  return text.toLowerCase().normalize("NFKC").replace(/[\s‐‑–—-]+/g, "");
}

document.addEventListener("DOMContentLoaded", () => {
  const $ = selector => document.querySelector(selector);
  const tools = [...document.querySelectorAll(".tool-card")];
  const sections = [...document.querySelectorAll(".tool-group")];
  const categories = [...document.querySelectorAll("[data-group]")];
  const layouts = [...document.querySelectorAll("[data-layout]")];
  const search = $("#search");
  const mode = $("#tool-mode");
  const stored = readPreference("cnt-lab-favorites", []);
  const saved = new Set(Array.isArray(stored) ? stored : []);
  let group = "";
  let favoritesOnly = false;

  function updateStar(card) {
    const marked = saved.has(card.dataset.service);
    const button = card.querySelector(".favorite");
    const name = card.querySelector("h3").textContent;
    button.setAttribute("aria-pressed", String(marked));
    button.title = (marked ? "取消收藏" : "收藏") + name;
  }

  function render() {
    const terms = search.value.trim().split(/\s+/).map(searchKey).filter(Boolean);
    const matches = tools.filter(card =>
      (!favoritesOnly || saved.has(card.dataset.service)) &&
      (!mode.value || mode.value === card.dataset.mode) &&
      terms.every(term => card.dataset.search.includes(term))
    );
    for (const button of categories) {
      const key = button.dataset.group;
      button.setAttribute("aria-pressed", String(key === group));
      button.querySelector("b").textContent = matches.filter(card => !key || card.parentElement.id === key).length;
    }
    const shown = matches.filter(card => !group || group === card.parentElement.id);
    for (const card of tools) card.hidden = !shown.includes(card);
    for (const section of sections) section.hidden = !section.querySelector("article:not([hidden])");
    const filtered = Boolean(terms.length || mode.value || group);
    $("#clearSearch").hidden = !search.value;
    $(".search-box kbd").hidden = Boolean(search.value);
    $(".result-note").hidden = !filtered && !favoritesOnly;
    $("#resultCount").textContent = (favoritesOnly ? "我的收藏" : "筛选结果") + " · " + shown.length + " 项";
    $("#reset").hidden = !filtered;
    $("#empty").hidden = shown.length > 0;
    if (!shown.length) {
      const firstVisit = favoritesOnly && !tools.some(card => saved.has(card.dataset.service));
      $("#empty h2").textContent = firstVisit ? "还没有收藏工具" : "没有找到匹配的工具";
      $("#empty p").textContent = firstVisit ? "点击工具右上角的星标，将常用工具保存在这台设备上。" : "试试其他关键词，或清除筛选条件。";
    }
  }

  function filterBy(category = "") {
    group = category;
    mode.value = "";
    search.value = "";
    render();
  }

  function navigate() {
    const hash = location.hash.slice(1);
    const log = hash === "usage";
    favoritesOnly = hash === "favorites";
    $("#catalog").hidden = log;
    $("#usage").hidden = !log;
    const current = log || favoritesOnly ? location.hash : "#top";
    for (const link of document.querySelectorAll(".main-nav a")) {
      if (link.hash === current) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    $(".health").open = false;
    const category = sections.find(section => section.id === hash);
    if (!log && hash !== "tools") filterBy(category?.id);
    if (category || hash === "tools") $("#tools").scrollIntoView();
    else window.scrollTo(0, 0);
  }

  function layout(name) {
    const list = name === "list";
    $(".tool-grid").classList.toggle("list-view", list);
    for (const button of layouts) button.setAttribute("aria-pressed", String((button.dataset.layout === "list") === list));
  }

  for (const card of tools) {
    const key = card.dataset.service;
    const link = card.querySelector(".tool-link");
    const category = card.parentElement.getAttribute("aria-label");
    card.dataset.search = searchKey([category, link.textContent, card.querySelector(".tool-type").textContent,
      card.querySelector(".tool-description").textContent, card.dataset.mode, card.dataset.keywords].join(" "));
    const row = document.createElement("li");
    const indicator = document.createElement("span");
    indicator.id = "health-" + key;
    const shortcut = document.createElement("a");
    shortcut.href = link.href;
    shortcut.textContent = link.textContent;
    row.append(shortcut, indicator);
    $("#healthList").append(row);
    updateStar(card);
    card.querySelector(".favorite").addEventListener("click", () => {
      const old = saved.has(key);
      if (old) saved.delete(key);
      else saved.add(key);
      $("#savedNote").textContent = (old ? "已取消收藏" : "已收藏") + link.textContent;
      savePreference("cnt-lab-favorites", [...saved]);
      updateStar(card);
      render();
      if (card.hidden) ($(".tool-card:not([hidden]) .favorite") || $("#showAll")).focus();
    });
  }

  for (const button of categories) button.addEventListener("click", () => {
    group = button.dataset.group;
    render();
  });
  for (const button of layouts) button.addEventListener("click", () => {
    layout(button.dataset.layout);
    savePreference("cnt-lab-layout", button.dataset.layout);
  });
  search.addEventListener("input", render);
  search.addEventListener("keydown", event => {
    if (event.isComposing || event.key !== "Enter") return;
    const visible = tools.filter(card => !card.hidden);
    if (visible.length === 1) visible[0].querySelector("a").click();
    else visible[0]?.querySelector("a").focus();
  });
  $("#clearSearch").addEventListener("click", () => { search.value = ""; render(); search.focus(); });
  $("#reset").addEventListener("click", () => filterBy());
  $("#showAll").addEventListener("click", () => { location.hash = "top"; filterBy(); search.focus(); });
  mode.addEventListener("change", render);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && $(".health").open) {
      $(".health").open = false;
      $(".health summary").focus();
    }
    if (event.key !== "/" || event.target.matches("input, select, textarea") ||
        event.ctrlKey || event.altKey || event.metaKey || $("#catalog").hidden) return;
    event.preventDefault();
    $(".health").open = false;
    search.focus();
    search.select();
  });
  document.addEventListener("click", event => {
    if (!event.target.closest(".health, #refreshServices")) $(".health").open = false;
  });
  window.addEventListener("hashchange", navigate);
  for (const link of document.querySelectorAll(".main-nav a, .brand")) {
    link.addEventListener("click", () => { if (location.hash === link.hash) navigate(); });
  }
  $("#refreshServices").addEventListener("click", checkServices);
  layout(readPreference("cnt-lab-layout", "grid"));
  navigate();
  checkServices();
});
