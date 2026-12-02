import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(here, "..", "assets");

export const name = "dsh-theme-rhine-lab";

const BASE = "/dsh-rhine";

const MIME = {
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml",
};

function text(rel) {
  try {
    return fs.readFileSync(path.join(assets, rel), "utf8");
  } catch {
    return "";
  }
}

function denied(req) {
  const site = String(req.headers["sec-fetch-site"] || "");
  if (site === "cross-site") return true;
  const host = String(req.headers.host || "").replace(/:\d+$/, "");
  if (host && host !== "127.0.0.1" && host !== "localhost" && host !== "[::1]") return true;
  return false;
}

function send(res, status, type, body, cache) {
  res.statusCode = status;
  if (type) res.setHeader("content-type", type);
  res.setHeader("cache-control", cache || "no-store, must-revalidate");
  res.setHeader("x-content-type-options", "nosniff");
  res.end(body);
}

function forbidden(res) {
  return send(res, 403, "text/plain; charset=utf-8", "forbidden");
}

function assetHandler(rel) {
  return function handle(req, res) {
    if (denied(req)) return forbidden(res);
    const file = path.join(assets, rel);
    let body;
    try {
      body = fs.readFileSync(file);
    } catch {
      return send(res, 404, "text/plain; charset=utf-8", "missing " + rel);
    }
    const cache = rel.endsWith(".woff2") ? "public, max-age=31536000, immutable" : "no-store, must-revalidate";
    return send(res, 200, MIME[path.extname(file)] || "application/octet-stream", body, cache);
  };
}

function fontHandler(req, res) {
  if (denied(req)) return forbidden(res);
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const file = path.basename(url.pathname) || String(url.searchParams.get("f") || "");
  if (!/^[A-Za-z0-9._-]+\.woff2$/.test(file)) {
    return send(res, 400, "text/plain; charset=utf-8", "bad font name");
  }
  let body;
  try {
    body = fs.readFileSync(path.join(assets, "fonts", file));
  } catch {
    return send(res, 404, "text/plain; charset=utf-8", "missing font");
  }
  return send(res, 200, "font/woff2", body, "public, max-age=31536000, immutable");
}

let stageCache = { stamp: "", body: null };

/* the reference page is 3.7 MB; serve it from a cache keyed by mtime+size */
function stageHandler(req, res) {
  if (denied(req)) return forbidden(res);
  const file = path.join(assets, "stage.html");
  let stamp = "0";
  try {
    const st = fs.statSync(file);
    stamp = Math.round(st.mtimeMs) + "-" + st.size;
  } catch {
    return send(res, 404, "text/plain; charset=utf-8", "missing stage.html");
  }
  if (stageCache.stamp !== stamp || !stageCache.body) {
    try {
      stageCache = { stamp, body: fs.readFileSync(file) };
    } catch {
      return send(res, 500, "text/plain; charset=utf-8", "unreadable stage.html");
    }
  }
  return send(res, 200, "text/html; charset=utf-8", stageCache.body);
}

function stampOf(rel) {
  try {
    const st = fs.statSync(path.join(assets, rel));
    return Math.round(st.mtimeMs) + "-" + st.size;
  } catch {
    return "0";
  }
}

function versionHandler(req, res) {
  if (denied(req)) return forbidden(res);
  const stamp = [stampOf("theme.js"), stampOf("theme.css"), stampOf("critical.css"), stampOf("boot.html"), stampOf("stage.html")].join("|");
  return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, stamp }));
}

function statusHandler(req, res) {
  if (denied(req)) return forbidden(res);
  const assetList = [];
  try {
    assetList.push(...fs.readdirSync(assets));
  } catch {}
  return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, name, assets: assetList }));
}

export default {
  name,
  apply(root) {
    /* Defensive on purpose: a throw here aborts the whole desktop boot, so every
       step degrades to "theme missing" instead of "app will not start". */
    try {
      /* the desktop host snapshots the index injection table exactly once, while
         this plugin is still applying: register the rows before anything awaits. */
      root.on("webserver/index-inject", (table) => {
        try {
          const critical = text("critical.css");
          const boot = text("boot.html");
          const bootstrap = text("bootstrap.js");
          if (critical) table.push({ kind: "style", placement: "head", text: critical });
          if (boot) table.push({ kind: "html", placement: "body", text: boot });
          if (bootstrap) table.push({ kind: "script", placement: "body", text: bootstrap });
        } catch (error) {
          console.error("[dsh-theme-rhine-lab] index injection failed", error);
        }
      });
    } catch (error) {
      console.error("[dsh-theme-rhine-lab] index-inject hook failed", error);
    }

    try {
      root.inject(["webServer"], (ctx) => {
        try {
          const exact = (routePath, handler) => ctx.webServer.register({ kind: "exact", path: routePath, handler });
          const prefix = (routePath, handler) => ctx.webServer.register({ kind: "prefix", path: routePath, handler });
          exact(BASE + "/theme.css", assetHandler("theme.css"));
          exact(BASE + "/theme.js", assetHandler("theme.js"));
          prefix(BASE + "/fonts", fontHandler);
          exact(BASE + "/status", statusHandler);
          exact(BASE + "/version", versionHandler);
          exact(BASE + "/stage.html", stageHandler);
        } catch (error) {
          console.error("[dsh-theme-rhine-lab] route registration failed", error);
        }
      });
    } catch (error) {
      console.error("[dsh-theme-rhine-lab] webServer injection failed", error);
    }
  },
};
