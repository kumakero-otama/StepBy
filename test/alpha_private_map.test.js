"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const map = fs.readFileSync("UI0/map/map.js","utf8");
const start = map.indexOf("let isCurrentUserPro = false;");
const end = map.indexOf("mount.prepend(row);",start) + "mount.prepend(row);\n}".length;
let panel = null, refresh = 0, clears = 0;
const dom = {documentElement:{lang:"ja"},querySelector:()=>({prepend:el=>{panel=el;}}),
  getElementById:()=>panel,createElement:()=>({style:{},setAttribute(){},append(...children){this.children=children;},remove(){panel=null;}})};
const context = vm.createContext({
  window:{APP_CONFIG:{ENVIRONMENT:"alpha"}},document:dom,
  applyMapInfoVisibility:()=>{refresh++;},hideTactileSessionCard(){},
  clearAllRecordsFromMap:()=>{clears++;},clearRoadInfoPointsFromMap:()=>{clears++;},clearOsmTactileWaysFromMap:()=>{clears++;}
});
vm.runInContext(map.slice(start,end),context);
const evaluate = code => vm.runInContext(code,context);
evaluate("updateAlphaPrivateMapControl()");
assert.equal(panel,null);
evaluate("isCurrentUserPro=true; updateAlphaPrivateMapControl()");
assert.equal(evaluate("alphaMapVisibility()"),"public");
const [toggle,caption] = panel.children;
assert.match(caption.textContent,/公開情報のみ/);
toggle.checked=true;
toggle.onchange();
assert.equal(evaluate("alphaMapVisibility()"),"with-private");
assert.match(caption.textContent,/公開＋自分の非公開＋受け取った共有/);
assert.equal(clears,0);
assert.equal(refresh,1);
toggle.checked=false;
toggle.onchange();
assert.equal(evaluate("alphaMapVisibility()"),"public");
assert.equal(clears,2);
evaluate("isCurrentUserPro=false; updateAlphaPrivateMapControl()");
assert.equal(panel,null);
assert.equal(evaluate("alphaMapVisibility()"),null);
