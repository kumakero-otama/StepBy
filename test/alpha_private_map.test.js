"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const map = fs.readFileSync("UI0/map/map.js","utf8");
const start = map.indexOf("let isCurrentUserPro = false;");
const end = map.indexOf("mount.prepend(row);",start) + "mount.prepend(row);\n}".length;
let panel = null, refresh = 0, clears = 0;
const dom = {documentElement:{lang:"ja"},querySelector:()=>({prepend:el=>{panel=el;}}),
  getElementById:()=>panel,createElement:()=>({style:{},attrs:{},setAttribute(key,value){this.attrs[key]=value;},append(...children){this.children=children;},remove(){panel=null;}})};
const context = vm.createContext({
  window:{APP_CONFIG:{ENVIRONMENT:"alpha"},addEventListener(){}},document:dom,
  applyMapInfoVisibility:()=>{refresh++;},hideTactileSessionCard(){},
  clearAllRecordsFromMap:()=>{clears++;},clearRoadInfoPointsFromMap:()=>{clears++;},clearOsmTactileWaysFromMap:()=>{clears++;}
});
vm.runInContext(map.slice(start,end),context);
const evaluate = code => vm.runInContext(code,context);
evaluate("updateAlphaPrivateMapControl()");
assert.equal(panel,null);
assert.equal(evaluate("alphaMapVisibility()"),"public","initial requests before PRO status is known must be public-only");
evaluate("isCurrentUserPro=true; updateAlphaPrivateMapControl()");
assert.equal(evaluate("alphaMapVisibility()"),"public");
const [caption,group] = panel.children;
const [off,toggle,on] = group.children;
assert.equal(caption.textContent,"非公開にしている地図情報を表示");
assert.equal(off.textContent,"OFF");
assert.equal(on.textContent,"ON");
assert.equal(toggle.attrs["aria-checked"],"false");
toggle.onclick();
assert.equal(evaluate("alphaMapVisibility()"),"with-private");
assert.equal(toggle.attrs["aria-checked"],"true");
assert.equal(clears,0);
assert.equal(refresh,1);
toggle.onclick();
assert.equal(evaluate("alphaMapVisibility()"),"public");
assert.equal(clears,2);
evaluate("isCurrentUserPro=false; updateAlphaPrivateMapControl()");
assert.equal(panel,null);
assert.equal(evaluate("alphaMapVisibility()"),"public");
context.window.APP_CONFIG.ENVIRONMENT="production";
assert.equal(evaluate("alphaMapVisibility()"),null);
