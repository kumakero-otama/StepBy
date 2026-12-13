"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("UI0/map/map.js","utf8");
const logic = source.slice(source.indexOf("function setTraceTagError"),source.indexOf("async function saveSessionTags"));
class Element {
  constructor(){this.classList={toggle(){},add(){},remove(){}};this.value="";}
  addEventListener(event,callback){this[event]=callback;}
  after(node){this.sibling=node;}
  remove(){this.removed=true;}
  closest(){return this;}
  getAttribute(){return "7";}
}
let calls=0;
const err=new Element(), list=new Element(), selected=new Element();
const context={window:{APP_CONFIG:{ENVIRONMENT:"alpha"}},HTMLElement:Element,
  document:{getElementById:id=>id==="trace-tag-error"?err:null,createElement:()=>new Element()},
  traceTagPanelEl:new Element(),traceTagErrorEl:err,traceTagListEl:list,traceTagSelectedEl:selected,
  traceTagSearchEl:null,traceMemoPanelEl:null,traceMemoInputEl:null,traceTagOptions:[],selectedTraceTagIds:new Set(),
  isCurrentUserPro:true,escapeHtml:String,normalizeTactileTags:tags=>tags || [],
  getTraceTagText:()=>({noMatch:"なし",noSelection:"未選択",privateScope:"非公開"}),
  fetchStepByMapLayer:async()=> ++calls===1 ? {ok:false,status:502} :
    {ok:true,json:async()=>({tags:[{id:7,label:"柵",osmExportable:false}]})},
  console:{warn(){}}
};
vm.runInNewContext(logic,context);
(async()=>{
  context.initTraceTagUiEvents();
  await context.prepareTraceTagModal();
  assert.equal(err.sibling.textContent,"タグを再読み込み");
  await err.sibling.onclick();
  assert.match(list.innerHTML,/data-tag-id="7".*柵/);
  list.click({target:new Element()});
  assert.ok(context.selectedTraceTagIds.has(7));
  assert.match(selected.innerHTML,/柵/);
  await context.prepareTraceTagModal();
  assert.equal(calls,2);
})().catch(error=>{console.error(error);process.exitCode=1;});
