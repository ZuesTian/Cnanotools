"""Read-only CNT probes. Use --loopback on the Caddy host, omit for public DNS."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from http.client import HTTPSConnection, HTTPException
import json
import re
import socket
import ssl
import time
from urllib.parse import urljoin, urlsplit

DOMAIN = "47.236.76.214.nip.io"
ORIGIN = "https://zuestian.github.io"
SITES = {
    # host prefix, page title marker, first-party script
    "vision": ("cnt-vision", None, None),
    "opt": ("opt-cnt", "OptCNT", "app.js"),
    "tem": ("tem-cnt", "TEM CNT", "static/js/app.js"),
    "sem": ("sem", "SEM CNT", "static/js/app.js"),
    "grain": ("grain-peak", "GrainPeak", "app.js"),
    "uv": ("uv-spectrum", "UV Spectrum", "core.js"),
    "raman": ("raman", "RamanFit", "app.js"),
    "xrd": ("cnt-xrd", "XRD", None),
    "bet": ("", "CNT-BET", "js/init.js"),
    "production": ("cnt-analysis", "生产数据分析", "assets/index-"),
    "furnace": ("sim-db", "模拟数据库", "catalog.js"),
}
TLS = ssl.create_default_context()
EXTRA_SCRIPTS = {
    "opt": ("review.js",),
    "bet": ("js/evaluation.js", "js/review.js"),
    "grain": ("spectrum-chart.js",),
    "uv": ("spectrum-chart.js", "app.js", "spectral-fit.js", "spectral-ui.js", "transition-reference.js"),
    "raman": ("spectrum-chart.js", "fit-review.js", "transition-reference.js"),
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(host, path, loopback, types, origin=False):
    conn = HTTPSConnection(host, timeout=7, context=TLS)
    try:
        if loopback:
            sock = socket.create_connection(("127.0.0.1", 443), timeout=7)
            conn.sock = TLS.wrap_socket(sock, server_hostname=host)
        headers = {"Origin": ORIGIN} if origin else {}
        conn.request("GET", path, headers=headers)
        response = conn.getresponse()
        require(response.status == 200, f"{path} HTTP {response.status}")
        require(response.headers.get_content_type() in types, f"{path} unexpected type")
        if origin:
            allowed = response.headers.get_all("Access-Control-Allow-Origin")
            require(allowed == [ORIGIN] or (path == "/api/usage/daily" and allowed == ["*"]),
                    f"{path} CORS")
        limit = 128 * 1024 if origin else 4 * 1024 * 1024
        raw = response.read(limit + 1)
        require(0 < len(raw) <= limit and response.length in (None, 0), f"{path} size")
        return raw.decode("utf-8-sig")
    finally:
        conn.close()


def check_health(key, body):
    require(isinstance(body, dict), "health format")
    if key == "bet":
        require(body.get("ok") is True and all(
            body["model_status"][model]["status"] == "ready"
            for model in ("mwcnt_bet", "swcnt_bet", "mwcnt_resistivity")
        ), "BET models unavailable")
    elif key == "tem":
        require(body["data"]["status"] == "ok" and body["data"]["model"]["loaded"] is True,
                "TEM model unavailable")
    elif key == "sem":
        require(body.get("status") == "ok" and {"classic", "skeleton"} <= set(body.get("modes", [])),
                "SEM analysis modes unavailable")
    else:
        require(body.get("status") == "ok", "unhealthy")


def check_page(host, path, title, script, loopback, extras=()):
    html = read(host, path, loopback, {"text/html"})
    require(re.search(r"<title>[^<]*" + re.escape(title), html) and "</html>" in html.lower(),
            "wrong or incomplete document")
    if script:
        sources = re.findall(r"""<script\b[^>]*\bsrc=["']([^"']+)""", html)
        base = "https://" + host + path
        candidates = [urlsplit(urljoin(base, src)) for src in sources]
        for name in (script, *extras):
            expected = urljoin(path, name)
            asset = next((u for u in candidates if u.netloc == host and u.scheme == "https"
                          and (u.path == expected or (name.endswith("-") and u.path.startswith(expected)))
                          and u.path.endswith((".js", ".mjs"))), None)
            require(asset, "missing entry script " + name)
            target = asset.path + ("?" + asset.query if asset.query else "")
            js_types = {"text/javascript", "application/javascript"}
            source = read(host, target, loopback, js_types)
            if host == "tem-cnt." + DOMAIN and name == "static/js/app.js":
                module = re.search(r'from "\./features/(qc-panel\.js(?:\?v=[\w.-]+)?)"', source)
                require(module, "missing TEM QC panel")
                panel = read(host, "/static/js/features/" + module[1], loopback, js_types)
                review = re.search(r'from "\./(qc-review\.js(?:\?v=[\w.-]+)?)"', panel)
                require(review, "missing TEM QC engine")
                read(host, "/static/js/features/" + review[1], loopback, js_types)
            if name == "app.mjs" and path.endswith("/vision/"):
                module = re.search(r'from "\./(measure\.mjs(?:\?v=[\w.-]+)?)"', source)
                require(module, "missing visual measurement module")
                read(host, path + module[1], loopback, js_types)
            if host == "sem." + DOMAIN and name == "static/js/app.js":
                module = re.search(r'from "\./(morphology\.mjs(?:\?v=[\w.-]+)?)"', source)
                require(module, "missing SEM morphology module")
                read(host, "/static/js/" + module[1], loopback, js_types)
            if host == "cnt-analysis." + DOMAIN and name == "assets/index-":
                chunk = re.search(r'ProcessView-[\w-]+\.js', source)
                require(chunk, "missing process monitor view")
                read(host, "/assets/" + chunk[0], loopback, js_types)
    return html


def check(key, loopback):
    if key == "portal":
        page = check_page("zuestian.github.io", "/Cnanotools/", "CNT Lab", "app.js", False)
        require(set(re.findall('data-service="([^"]+)"', page)) == set(SITES), "portal inventory")
        check_page("zuestian.github.io", "/Cnanotools/vision/", "视觉问答", "app.mjs", False)
        return
    prefix, title, script = SITES[key]
    host = (prefix + "." if prefix else "") + DOMAIN
    body = json.loads(read(host, "/health", loopback, {"application/json"}, origin=True))
    check_health(key, body)
    if key == "vision":
        data = json.loads(read(host, "/api/usage/daily", loopback, {"application/json"}, origin=True))
        today = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
        require(data["date"] == data["today"] == today and set(data["counts"]) == set(SITES)
                and all(type(n) is int and n >= 0 for n in data["counts"].values()), "usage data")
    else:
        html = check_page(host, "/", title, script, loopback, EXTRA_SCRIPTS.get(key, ()))
        if key == "raman":
            reference = json.loads(read(host, "/api/kataura", loopback, {"application/json"}))
            require(isinstance(reference.get("transitions"), list) and reference["transitions"],
                    "missing Raman reference")
        if key == "xrd":
            require("Worker" in html and "XRDML" in html, "missing XRD engine")
            require('id="fitStandard"' in html and 'id="stressRows"' in html, "missing XRD metrology")
        if key == "furnace":
            catalog = json.loads(read(host, "/datasets.json", loopback, {"application/json"}))
            require(isinstance(catalog, list) and catalog, "empty catalog")
            require(any(entry.get("path") == "/oc-furnace-report-plain-v6/" for entry in catalog),
                    "missing furnace report")
            read(host, "/oc-furnace-report-plain-v6/", loopback, {"text/html"})


def probe(key, loopback):
    start = time.monotonic()
    for attempt in range(2):
        try:
            check(key, loopback)
            return True, f"OK {key} {time.monotonic()-start:.2f}s attempts={attempt+1}"
        except (OSError, HTTPException, ValueError, TypeError, KeyError, AttributeError) as exc:
            # Never log a response body, visitor data, or client credentials.
            reason = str(exc) if type(exc) is ValueError else type(exc).__name__
            if not attempt:
                time.sleep(1)
    return False, f"FAIL {key} {reason}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--loopback", action="store_true")
    parser.add_argument("--only", choices=list(SITES) + ["portal"], action="append")
    args = parser.parse_args()
    keys = args.only or list(SITES) + ([] if args.loopback else ["portal"])
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda k: probe(k, args.loopback), keys))
    for _, line in results:
        print(line)
    return int(not all(passed for passed, _ in results))


if __name__ == "__main__":
    raise SystemExit(main())
