"use strict";
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const source=fs.readFileSync("UI0/map/alpha-share-notices.js","utf8");
const calls=[],events={},rendered=[];
let paint;
const element=()=>({children:[],style:{},isConnected:true,append(...nodes){this.children.push(...nodes);},
  setAttribute(){},remove(){this.isConnected=false;}});
const document={documentElement:{lang:"ja"},visibilityState:"visible",createElement:element,
  querySelector:()=>null,body:{append:node=>rendered.push(node)},
  getElementById:id=>id==="safety-confirm-accept"?{addEventListener:(_,cb)=>events.accept=cb}:null,
  addEventListener:(name,cb)=>events[name]=cb};
const window={APP_CONFIG:{ENVIRONMENT:"alpha"},addEventListener(){},removeEventListener(){},
  requestAnimationFrame:cb=>paint=cb,
  AuthToken:{authFetch:async(url,options)=>{
    calls.push({url,options});
    return {ok:true,json:async()=>({notices:[{id:"a",sender:"山田",kind:"place"},{id:"b",sender:"佐藤",kind:"path"}]})};
  }}};
vm.runInNewContext(source,{document,window,sessionStorage:{getItem:()=>null},
  MutationObserver:class{observe(){}disconnect(){}}});
(async()=>{
  assert.equal(calls.length,0);
  events.accept();
  await new Promise(setImmediate);
  assert.equal(calls.length,1,"do not acknowledge before rendering");
  assert.equal(rendered[0].children[1].className,"map-changelog-close");
  assert.deepEqual(rendered[0].children[0].children.map(x=>x.textContent),[
    "山田さんから地点情報が共有されました。","佐藤さんから道情報が共有されました。"]);
  paint();
  assert.deepEqual(JSON.parse(calls[1].options.body).ids,["a","b"]);
  events.visibilitychange();
  assert.equal(calls.length,2);
})().catch(error=>{console.error(error);process.exitCode=1;});
