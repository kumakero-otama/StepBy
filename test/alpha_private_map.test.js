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
  applyMapInfoVisibility:()=>{refresh++;},hideTactileSessionCard(){},saveMapReturnCache(){},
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

context.window.APP_CONFIG.ENVIRONMENT="alpha";
const storage=new Map();
let center={lat:34.66,lng:133.92}, zoom=18, follow=false;
Object.assign(context,{
  currentUserId:7, ALPHA_MAP_RETURN_STATE_KEY:"test.alpha",
  sessionStorage:{setItem:(key,value)=>storage.set(key,value),getItem:key=>storage.get(key)},
  map:{getCenter:()=>center,getZoom:()=>zoom,setView:(value,level)=>{center={lat:value[0],lng:value[1]};zoom=level;}},
  isCenterCurrentEnabled:()=>follow,osmTileViewportReady:false,suppressAutoCenterAfterReturn:false,
});
vm.runInContext(map.slice(map.indexOf("function saveMapReturnCache()"),map.indexOf("function loadMapReturnCache()")),context);
vm.runInContext(map.slice(map.indexOf("function restoreAlphaMapReturnState()"),map.indexOf("function saveLastKnownLocation(")),context);
evaluate("isCurrentUserPro=true; alphaPrivateMapEnabled=true; saveMapReturnCache()");
assert.deepEqual(JSON.parse(storage.get("test.alpha.7")),{center:{lat:34.66,lng:133.92},zoom:18,privateEnabled:true});
center={lat:35,lng:139};zoom=13;
evaluate("isCurrentUserPro=false; alphaPrivateMapEnabled=false; restoreAlphaMapReturnState()");
assert.deepEqual(center,{lat:34.66,lng:133.92});
assert.equal(zoom,18);
assert.equal(evaluate("alphaMapVisibility()"),"public","private state cannot bypass PRO confirmation");
evaluate("isCurrentUserPro=true");
assert.equal(evaluate("alphaMapVisibility()"),"with-private");
follow=true;center={lat:36,lng:140};zoom=13;
evaluate("restoreAlphaMapReturnState()");
assert.deepEqual(center,{lat:36,lng:140});
assert.equal(zoom,18);
evaluate("currentUserId=8; alphaPrivateMapEnabled=false; restoreAlphaMapReturnState()");
assert.equal(evaluate("alphaMapVisibility()"),"public","another account must not inherit the private switch");
