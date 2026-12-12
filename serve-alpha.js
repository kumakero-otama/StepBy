"use strict";

const {createServer} = require("node:http");
const {createReadStream, statSync, realpathSync} = require("node:fs");
const {join} = require("node:path");
const files = new Set(["/alpha.html", "/alpha.js", "/debug-list.html", "/publication-scope.html", "/alpha-icon.png"]);
const uiRoot = realpathSync(join(__dirname, "UI0"));
const mime = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", png: "image/png", svg: "image/svg+xml",
  jpg: "image/jpeg", webmanifest: "application/manifest+json" };
createServer((req, res) => {
  const urlPath = new URL(req.url, "http://localhost").pathname;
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
      "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline' https://unpkg.com; style-src 'self' 'unsafe-inline' https://unpkg.com; img-src 'self' data: blob: https://*.tile.openstreetmap.org https://unpkg.com; connect-src 'self'; worker-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" });
    if (req.method === "HEAD") res.end();
    else if (relative === "config.js") res.end('window.APP_CONFIG = { APP_BASE_PATH: "/StepBy/UI0", API_BASE_URL: location.origin, ENVIRONMENT: "alpha" };');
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
