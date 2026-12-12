"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("UI0/map/map.js","utf8");
const segment = source.slice(source.indexOf("async function fetchStepByMapLayer"),source.indexOf("// session_pathsを取得して表示"));
assert.match(source,/AppPath\.toApp\("\/assets\/current-location-pin\.svg"\)/);
assert.ok(fs.statSync("UI0/assets/current-location-pin.svg").size > 0);
function harness(statuses, environment = "alpha", onWait = () => {}) {
  const calls = [];
  const ctx = {window:{APP_CONFIG:{ENVIRONMENT:environment}},
    authFetch:async path => {
      calls.push(path);
      const status = statuses.shift();
      return {status,headers:new Headers()};
    },
    setTimeout:resolve => {onWait();resolve();}};
  vm.runInNewContext(segment,ctx);
  return {calls,fetch:ctx.fetchStepByMapLayer};
}
(async () => {
  for (const path of ["/api/records","/api/road-info"]) {
    const retry = harness([502,200]);
    assert.equal((await retry.fetch(path,() => true)).status,200);
    assert.deepEqual(retry.calls,[path,path]);
    for (const [status,env] of [[401,"alpha"],[502,"production"]]) {
      const noRetry = harness([status],env);
      assert.equal((await noRetry.fetch(path,() => true)).status,status);
      assert.equal(noRetry.calls.length,1);
    }
    let enabled = true;
    const cancelled = harness([503], "alpha", () => {enabled=false;});
    await cancelled.fetch(path,() => enabled);
    assert.equal(cancelled.calls.length,1);
  }
})().catch(error => {console.error(error);process.exitCode=1;});
