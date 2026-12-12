"use strict";

const {createServer} = require("node:http");
const {createReadStream} = require("node:fs");
const {join} = require("node:path");
const files = new Set(["/alpha.html", "/alpha.js", "/debug-list.html", "/publication-scope.html", "/alpha-icon.png"]);
createServer((req, res) => {
  const urlPath = new URL(req.url, "http://localhost").pathname;
  const file = urlPath === "/" ? "/alpha.html" : urlPath;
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
