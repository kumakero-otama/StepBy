"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("UI0/map/map.js","utf8");
const start = source.indexOf('if ("geolocation" in navigator) {');
const end = source.indexOf("  let watchId", start);
const optionsUsed = [], accepted = [], notices = [];
const ctx = {window:{APP_CONFIG:{ENVIRONMENT:"alpha"}},document:{visibilityState:"visible"},latestLocation:null,
  navigator:{geolocation:{getCurrentPosition(ok,fail,options){optionsUsed.push({ok,fail,options});}}},
  coordsEl:null,lastUpdatedEl:null,console:{error(){}},logMapEvent(){},
  showMapToast:text=>notices.push(text),handleNewLocation:(...fix)=>accepted.push(fix)};
vm.runInNewContext(source.slice(start,end) + "requestPosition(); }",ctx);
assert.equal(optionsUsed[0].options.enableHighAccuracy,true);
optionsUsed[0].fail({code:3});
assert.equal(optionsUsed[1].options.enableHighAccuracy,false);
assert.equal(optionsUsed[1].options.maximumAge,0);
optionsUsed[0].fail({code:2});
assert.equal(optionsUsed.length,2,"must not run parallel fallbacks");
optionsUsed[1].ok({coords:{latitude:0,longitude:0,accuracy:40}});
assert.deepEqual(accepted,[[0,0,40]]);
optionsUsed[0].fail({code:1});
assert.equal(optionsUsed.length,2,"permission denial must not trigger fallback");
assert.equal(notices.length,1);
