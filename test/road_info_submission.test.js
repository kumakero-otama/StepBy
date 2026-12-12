"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("UI0/post_road/Index.html", "utf8");
for (const [, attrs, source] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
  if (!attrs.includes("src=")) new vm.Script(source);
}
assert.match(html, /await window.StepByRoadInfoQueue.enqueue\(body, submissionId\);\s*clearInputsAndGoBack\(\)/);
assert.doesNotMatch(html, /type: "background-fetch"|keepalive: true/);
assert.match(html, /bodySize > 30 \* 1024 \* 1024/);
const map = fs.readFileSync("UI0/map/map.js", "utf8");
new vm.Script(map);
assert.match(map, /confirmLegacyOwner: true/);
assert.match(map, /job.status === "blocked"/);
assert.match(map, /detail.status === "completed"[\s\S]{0,300}loadAndShowRoadInfoPoints/);
const storage = fs.readFileSync("UI0/map/async-record-queue.js", "utf8");
assert.match(storage, /tx.oncomplete = \(\) => resolve\(request.result\)/);
console.log("Road submissions persist before navigation, preserve failures and refresh only after saving");
