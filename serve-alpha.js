"use strict";

const {createServer, request} = require("node:http");
const {createReadStream, statSync, realpathSync} = require("node:fs");
const {join} = require("node:path");
const {randomUUID} = require("node:crypto");
// αの画面確認専用。プロセス再起動で消え、本番認証・DBとは無関係。
const guests = new Map();
let guestId = 0;
const alphaGoogleClientId = process.env.STEPBY_ALPHA_GOOGLE_CLIENT_ID || "";
const alphaAuthRoutes = new Set(["/auth/google", "/auth/google/signup", "/auth/me", "/auth/logout", "/auth/guest", "/auth/profile", "/auth/profile/update"]);
const alphaApiRoutes = new Set(["config","changelog-views","records","road-info","post-tags","pro-status","session","session-tags","tactile-tags","tactile-session-info","trace","osm-tactile-tiles","osm-tactile-ways","osm-walkable-network","tactile-ranking","stats","client-logs","alpha-sharing"]);
function json(res, status, value) {
  res.writeHead(status, {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}).end(JSON.stringify(value));
}
const files = new Set(["/alpha.html", "/alpha.js", "/debug-list.html", "/publication-scope.html", "/alpha-icon.png"]);
const uiRoot = realpathSync(join(__dirname, "UI0"));
const mime = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", png: "image/png", svg: "image/svg+xml",
  jpg: "image/jpeg", webmanifest: "application/manifest+json" };
createServer((req, res) => {
  const urlPath = new URL(req.url, "http://localhost").pathname;
  const api = /^\/api\/([a-z-]+)(?:\/|$)/.exec(urlPath);
  if (alphaGoogleClientId && (alphaAuthRoutes.has(urlPath) || (api && alphaApiRoutes.has(api[1])) ||
      (req.method === "GET" && urlPath.startsWith("/uploads/")))) {
    const headers = {...req.headers, "x-forwarded-proto": "https"};
    const upstream = request({hostname:"127.0.0.1", port:8796, path:urlPath + new URL(req.url, "http://localhost").search, method:req.method, headers}, response => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.setTimeout(15000, () => upstream.destroy());
    upstream.on("error", () => {
      if (!res.headersSent) json(res, 502, {error:"alpha_auth_unavailable"});
      else res.destroy();
    });
    req.pipe(upstream);
    return;
  }
  if (urlPath === "/auth/guest" && req.method === "POST") {
    if (req.headers["sec-fetch-site"] === "cross-site" || !/^application\/json\b/i.test(req.headers["content-type"] || "")) {
      return json(res, 403, {error:"alpha_request_not_allowed"});
    }
    let body = "";
    req.setEncoding("utf8");
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 4096) req.destroy();
    });
    req.on("end", () => {
      let data;
      try { data = JSON.parse(body); } catch { return json(res, 400, {error:"invalid_json"}); }
      if (data?.terms_accepted !== true || data?.privacy_accepted !== true) return json(res, 400, {error:"consent_required"});
      const token = randomUUID();
      const user = {userId: ++guestId, username:"αテストゲスト", isGuest:true, provider:"guest", proMode:false};
      if (guests.size >= 128) guests.delete(guests.keys().next().value);
      guests.set(token, user);
      json(res, 200, {authenticated:true, access_token:token, user});
    });
    return;
  }
  if (urlPath === "/auth/me" && req.method === "GET") {
    const user = guests.get((req.headers.authorization || "").replace(/^Bearer /i, ""));
    return json(res, user ? 200 : 401, user ? {authenticated:true,user} : {error:"unauthorized"});
  }
  if (urlPath === "/auth/google" && req.method === "POST") {
    req.resume();
    return json(res, 503, {error:"α版のGoogle認証は未接続です。ゲストをご利用ください。"});
  }
  if (urlPath === "/") {
    res.writeHead(302, { Location: "/StepBy/UI0/auth/login.html", "Cache-Control": "no-store" }).end();
    return;
  }
  const file = urlPath;
  if (file.startsWith("/StepBy/UI0/") && ["GET", "HEAD"].includes(req.method)) {
    const relative = file.slice("/StepBy/UI0/".length);
    const type = mime[relative.split(".").at(-1)];
    let target;
    try {
      if (!type || relative.split("/").some(part => !/^[\w.-]+$/.test(part) || part.startsWith("."))) throw Error();
      target = realpathSync(join(uiRoot, relative));
      if (!target.startsWith(uiRoot + "/") || !statSync(target).isFile()) throw Error();
    } catch {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline' https://unpkg.com https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://unpkg.com https://accounts.google.com; frame-src https://accounts.google.com; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://unpkg.com; connect-src 'self' https://accounts.google.com; worker-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" });
    if (req.method === "HEAD") res.end();
    else if (relative === "config.js") res.end('window.APP_CONFIG = { APP_BASE_PATH: "/StepBy/UI0", API_BASE_URL: location.origin, ENVIRONMENT: "alpha", GOOGLE_CLIENT_ID: ' + JSON.stringify(alphaGoogleClientId) + ' };');
    else createReadStream(target).pipe(res);
    return;
  }
  if (!["GET", "HEAD"].includes(req.method) || !files.has(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": file.endsWith(".png") ? "image/png" : file.endsWith(".js") ? "text/javascript; charset=utf-8" : "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    "X-Content-Type-Options": "nosniff",
  });
  if (req.method === "HEAD") res.end();
  else createReadStream(join(__dirname, file === "/alpha-icon.png" ? "UI0/assets/map_stepby_icon.png" : file.slice(1))).pipe(res);
}).listen(8797, "127.0.0.1");
