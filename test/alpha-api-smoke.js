"use strict";
// α配信先の確認用。認証データ・テストレコードは作成しない。
const assert = require("node:assert/strict");
const origin = new URL(process.argv[2] || "http://127.0.0.1:8797").origin;
if (!["http://127.0.0.1:8797", "https://otamamacbook-pro.tail5de5e1.ts.net:8443"].includes(origin)) {
  throw new Error("alpha URL required");
}
async function check(path, expected) {
  const response = await fetch(origin + path, {signal: AbortSignal.timeout(10000)});
  assert.equal(response.status, expected, path);
  return response;
}
(async () => {
  const config = await (await check("/StepBy/UI0/config.js", 200)).text();
  assert.match(config, /API_BASE_URL: location.origin/);
  const map = await (await check("/StepBy/UI0/map/Index.html", 200)).text();
  assert.doesNotMatch(map, /操作見本/);
  await check("/StepBy/UI0/assets/account_default.png", 200);
  await check("/api/config", 200);
  for (const route of ["/api/records", "/api/road-info", "/api/changelog-views", "/auth/me"]) {
    await check(route, 401);
  }
  await check("/api/osm/reviews", 404);
  console.log("Alpha API routing and authentication boundaries passed (no test records created)");
})().catch(error => { console.error(error); process.exitCode = 1; });
