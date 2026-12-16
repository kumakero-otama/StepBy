"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("UI0/alpha-publication.js", "utf8");
for (const suffix of ["","_en","_hi"]) {
  const page=fs.readFileSync(`UI0/post_road/Index${suffix}.html`,"utf8");
  assert.match(page,/rel="stylesheet" href="\.\.\/alpha-sharing-controls\.css(?:\?[^"]+)?"/);
  assert.match(page,/<section id="alpha-point-publication-section" hidden>\s*<div id="alpha-point-publication" class="tag-panel"/);
  assert.doesNotMatch(page,/share_group_green/);
  assert.match(page,/<div id="post-point-actions" class="actions">\s*<button[^>]+class="submit/);
  const detail=fs.readFileSync(`UI0/road_info_detail/Index${suffix}.html`,"utf8");
  assert.match(detail,/class="posts-head"[\s\S]*?id="post-count"[\s\S]*?id="post-self-btn"[\s\S]*?id="posts-list"/);
  const map=fs.readFileSync(`UI0/map/Index${suffix}.html`,"utf8");
  assert.match(map,/<section id="alpha-trace-publication-section" class="trace-tag-panel hidden"[\s\S]*?<h3[^>]+class="trace-tag-title"/);
}
class Node {
  constructor() {
    this.children = [];
    this.listeners = {};
    this.style = {};
    this.dataset = {};
    this.value = "";
    this.textContent = "";
    const classes = new Set();
    this.classList = {
      add:className=>classes.add(className),
      toggle:(className,enabled)=>enabled?classes.add(className):classes.delete(className),
    };
  }
  append(...children) { this.children.push(...children); for(const child of children)if(child instanceof Node)child.parent=this; }
  add(option) { this.append(option); }
  replaceChildren(...children) { this.children = children; }
  setAttribute() {}
  addEventListener(event, callback) { this.listeners[event] = callback; }
  querySelector(selector) { return this.children.find(child=>child?.className===selector.slice(1)); }
  remove() { if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this); }
}
function setup(environment = "alpha") {
  const mounts = Object.fromEntries(
    ["settings", "point-publication", "trace-publication", "post-point-actions", "trace-confirm-modal",
      "trace-confirm-cancel"].map(key => [key, new Node()])
  );
  const body=new Node(),traceActions=new Node();
  traceActions.className="trace-confirm-actions";
  mounts["trace-confirm-modal"].append(traceActions);
  const calls = [];
  let defaults = {is_pro:true, tactile_level:0, location_level:0};
  const window = {
    APP_CONFIG:{ENVIRONMENT:environment},
    AuthToken:{authFetch:async (path, options) => {
      calls.push({path,options});
      return {ok:true, json:async () => path.includes("/users") ? {users:path.endsWith("q=")
        ? [{id:"42",username:"Fixture",bookmarked:true},{id:"44",username:"Aaron",bookmarked:false}]
        : [{id:"43",username:"Test search",bookmarked:false}]} : defaults};
    }}
  };
  const context = vm.createContext({
    window,
    URLSearchParams,
    setTimeout:callback=>callback(),
    clearTimeout(){},
    Option: class {constructor(text,value){this.text=text;this.value=value;}},
    document: {
      body,
      documentElement:{lang:"ja"},
      createElement:() => new Node(),
      createTextNode:text => text,
      getElementById:id => mounts[id.replace(/^alpha-(?:publication-)?/,"")]
    }
  });
  vm.runInContext(fs.readFileSync("UI0/alpha-sharing-controls.js","utf8"),context);
  vm.runInContext(source,context);
  return {window,mounts,calls,body,traceActions,setDefaults:value => {defaults = value;}};
}

(async () => {
  const production = setup("production");
  assert.equal(production.calls.length, 0);
  assert.equal(production.window.StepByAlphaPointPublication, undefined);
  const {window,mounts,calls,body,traceActions,setDefaults} = setup();
  await assert.rejects(() => window.StepByAlphaPointPublication(0), /確認してから/);
  assert.equal((await window.StepByAlphaPointPublication(0)).publicationLevel, 0);
  await assert.rejects(() => window.StepByAlphaPointPublication(1), /写真を外す/);
  const [,pointGroup,pointNotice] = mounts["point-publication"].children[0].children;
  const pointToggle=pointGroup.children[1].children[0];
  assert.equal(pointNotice.textContent,"");
  pointToggle.checked = true;
  pointToggle.listeners.change();
  assert.equal(pointNotice.textContent,"この記録はStepByに公開されます。");
  assert.equal((await window.StepByAlphaPointPublication(1)).publicationLevel, 1);
  const pointShare = mounts["post-point-actions"].children[0];
  assert.match(pointShare.children[0].src,/share_white\.png$/);
  assert.equal(pointShare.hidden,false);
  assert.equal(mounts["point-publication"].children.length,2,"public settings must not contain recipient search");
  assert.ok(!calls.some(call=>call.path.includes("/users")),"do not search until the popup opens");
  pointShare.onclick();
  let pointDialog=body.children.at(-1);
  const searchBox = pointDialog.children[1];
  const input = searchBox.children[0];
  assert.equal(input.placeholder,"共有先ユーザーを選ぶ");
  await new Promise(setImmediate);
  assert.ok(calls.some(call=>call.path.includes("mode=pro&q=")),"must fetch candidates without typing");
  input.value="";
  input.listeners.focus();
  await new Promise(setImmediate);
  assert.equal(searchBox.children[3].children[0].children[0].textContent,"Fixture");
  const candidateList=searchBox.children[3];
  const star=candidateList.children[1].children[1];
  assert.match(star.children[0].src,/outline\.png$/);
  await star.onclick();
  assert.equal(candidateList.children[0].children[0].textContent,"Aaron");
  assert.match(candidateList.children[0].children[1].children[0].src,/filled\.png$/);
  assert.equal((await window.StepByAlphaPointPublication(0)).sharePeerId,undefined);
  input.value="Test search";
  await input.listeners.input();
  await new Promise(setImmediate);
  assert.ok(calls.some(call=>call.path.endsWith("q=Test+search")));
  await searchBox.children[3].children[0].children[0].onclick();
  assert.equal((await window.StepByAlphaPointPublication(0)).sharePeerId,undefined,"draft recipient is not committed");
  assert.equal(searchBox.children[1].children[0].textContent,"Test search ×");
  await pointDialog.children[3].children[1].onclick();
  assert.equal((await window.StepByAlphaPointPublication(0)).sharePeerId,"43");
  pointShare.onclick();
  pointDialog=body.children.at(-1);
  await new Promise(setImmediate);
  await pointDialog.children[1].children[1].children[0].onclick();
  await pointDialog.children[3].children[1].onclick();
  assert.equal((await window.StepByAlphaPointPublication(0)).sharePeerId,undefined);

  assert.equal((await window.StepByAlphaTracePublication(false))(), 2);
  const trace = await window.StepByAlphaTracePublication(true);
  assert.equal(trace(), 0);
  const [,traceGroup,traceNotice] = mounts["trace-publication"].children[0].children;
  const traceToggle=traceGroup.children[1].children[0];
  traceToggle.checked = true;
  traceToggle.listeners.change();
  assert.equal(traceNotice.textContent,"この記録はStepByに公開されます。");
  assert.equal(trace(), 2);
  traceToggle.checked = false;
  traceToggle.listeners.change();
  assert.equal(traceNotice.textContent,"");
  traceActions.children[0].onclick();
  const traceDialog=body.children.at(-1),traceSearch=traceDialog.children[1];
  await new Promise(setImmediate);
  traceSearch.children[0].value="Test search";
  traceSearch.children[0].listeners.input();
  await new Promise(setImmediate);
  await traceSearch.children[3].children[0].children[0].onclick();
  assert.equal(mounts["trace-publication"].children[1].value,"");
  await traceDialog.children[3].children[1].onclick();
  assert.equal(mounts["trace-publication"].children[1].value,"43");
  let eligible=false;
  const limited=await window.StepByAlphaTracePublication(true,()=>eligible);
  const restricted=mounts["trace-publication"].children[0].children[1].children[1].children[0];
  assert.equal(restricted.disabled,true);
  assert.equal(limited(),0);
  eligible=true;
  window.StepByRefreshAlphaTracePublication();
  assert.equal(restricted.disabled,false);

  const [trigger,panel] = mounts.settings.children;
  assert.equal(panel.hidden,true);
  await trigger.listeners.click();
  assert.equal(panel.hidden,false);
  assert.equal(trigger.children[0].children[1],"地図情報の公開範囲");
  assert.equal(trigger.children[0].children[0].className,"accordion-trigger-icon");
  const [tactileRow,locationRow] = panel.children[0].children;
  assert.equal(tactileRow.children[1].textContent,"OFF");
  assert.equal(tactileRow.children[3].textContent,"ON");
  const tactile = tactileRow.children[2].children[0];
  const location = locationRow.children[2].children[0];
  assert.equal(tactile.disabled, false);
  location.checked=true;
  await location.listeners.change();
  assert.deepEqual(JSON.parse(calls.at(-1).options.body), {tactileLevel:0,locationLevel:1});
  setDefaults({is_pro:false,tactile_level:2,location_level:1});
  await trigger.listeners.click();
  await trigger.listeners.click();
  assert.equal(mounts.settings.hidden,true);
  assert.equal(tactile.disabled, true);
  assert.equal(location.checked, true);
  const before = calls.length;
  await location.listeners.change();
  assert.equal(calls.length,before);
  const standard = setup();
  standard.setDefaults({is_pro:false,tactile_level:2,location_level:1});
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(Object.keys(await standard.window.StepByAlphaPointPublication(1)),[]);
  assert.equal(standard.mounts["point-publication"].children[0].hidden,true);

  const changes=[];
  const editor=new Node();
  let accept=false, summary="";
  window.confirm=message=>{summary=message;return accept;};
  const {shareButton}=window.StepBySharingControls.sharingEditor(editor,{
    isPublic:false,canPublish:true,loadSelected:async()=>[{id:"42",username:"Fixture"}],
    setPublication:async enabled=>changes.push(["visibility",enabled]),
    replaceRecipients:async ids=>changes.push(["replace",Array.from(ids)])
  });
  await new Promise(setImmediate);
  const [,fields]=editor.children;
  const [visibility,,actions]=fields.children;
  visibility.children[1].children[1].children[0].checked=true;
  assert.equal(changes.length,0,"draft changes must not write to the server");
  await actions.children[0].onclick();
  assert.match(summary,/公開範囲：StepBy内に公開でよろしいですか/);
  assert.doesNotMatch(summary,/共有するユーザ/);
  assert.match(summary,/公開すると、この記録はStepByの利用者に表示されます/);
  assert.equal(changes.length,0,"cancelling confirmation must not save");
  accept=true;
  await actions.children[0].onclick();
  assert.deepEqual(changes,[["visibility",true]]);
  shareButton.onclick();
  const detailPopup=body.children.at(-1);
  await new Promise(setImmediate);
  await detailPopup.children[1].children[1].children[0].onclick();
  assert.deepEqual(changes,[["visibility",true]]);
  await detailPopup.children[3].children[1].onclick();
  assert.deepEqual(changes,[["visibility",true],["replace",[]]]);
  const compactEditor=new Node(),footer=new Node(),deleteButton=new Node();
  footer.append(deleteButton);
  footer.prepend=child=>footer.children.unshift(child);
  const compact=window.StepBySharingControls.sharingEditor(compactEditor,{
    isPublic:false,canPublish:true,publicationActions:footer,
    setPublication:async enabled=>changes.push(["compact",enabled])
  });
  footer.append(compact.shareButton);
  const [apply,remove,share]=footer.children;
  assert.equal(apply.children[1].textContent,"決定");
  assert.match(apply.children[0].src,/path_check_white\.png$/);
  assert.equal(remove,deleteButton);
  assert.equal(share,compact.shareButton);
  assert.equal(compactEditor.children[1].children.length,2,"publication controls have no nested action row");
  const toggle=compactEditor.children[1].children[0].children[1].children[1].children[0];
  toggle.checked=true;
  toggle.onchange();
  await apply.onclick();
  assert.deepEqual(changes.at(-1),["compact",true]);
  window.StepBySharingControls.openShareRoster(async()=>({
    owner:{id:"57",username:"Owner"},users:[{id:"42",username:"Recipient"}]
  }));
  await new Promise(setImmediate);
  const roster=body.children.at(-1).children[1];
  assert.equal(roster.children[0].children[0].textContent,"オーナー：Owner");
  assert.equal(roster.children[3].children[0].textContent,"Recipient");
  const block=roster.children[0].children[1],beforeBlock=calls.length;
  accept=false;
  await block.onclick();
  assert.equal(calls.length,beforeBlock);
  accept=true;
  await block.onclick();
  assert.equal(calls.at(-1).path,"/api/alpha-sharing/contact");
  assert.deepEqual(JSON.parse(calls.at(-1).options.body),{kind:"blocked",peerId:"57",enabled:true});
  assert.equal(roster.children[1].textContent,"このユーザーはすでにブロックされています。");
  await roster.children[0].children[2].onclick();
  assert.deepEqual(JSON.parse(calls.at(-1).options.body),{kind:"blocked",peerId:"57",enabled:false});
  assert.equal(roster.children[1].textContent,"");
  window.StepBySharingControls.openShareRoster(async()=>({
    owner:{id:"57",username:"Owner"},users:[],ownerBlocked:true
  }));
  await new Promise(setImmediate);
  const reopened=body.children.at(-1);
  assert.equal(reopened.children[0].children[1].textContent,"×");
  assert.match(reopened.children[1].children[1].textContent,/すでにブロック/);
  const {readGrantResult}=window.StepBySharingControls;
  const response=(ok,data)=>({ok,json:async()=>data});
  const unavailable={message:"選んだユーザーには共有できませんでした。共有先を変更してください。"};
  await assert.rejects(readGrantResult(response(true,{shared:false}),false),unavailable);
  await assert.rejects(readGrantResult(response(false,{error:"peer_not_found"}),false),unavailable);
  await assert.rejects(readGrantResult(response(false,{error:"recipient_unavailable"}),false,{replacement:true}),unavailable);
  await readGrantResult(response(true,{success:true}),false,{replacement:true});
  await assert.rejects(readGrantResult(response(false,{error:"database_unavailable"}),false),{message:""});
  await readGrantResult(response(true,{shared:true}),false);

  const mapSource = fs.readFileSync("UI0/map/map.js", "utf8");
  const processSource = mapSource.slice(mapSource.indexOf("async function processQueuedRecording("),
    mapSource.indexOf("function refreshVisibleMapDataAfterOsmChange("));
  const operations = [];
  const context = {
    window:{APP_CONFIG:{ENVIRONMENT:"alpha"}},
    currentUserId:7,
    authFetch:async (path, options) => { operations.push([path, JSON.parse(options.body)]); return {ok:true}; },
    requestBrowserTraceData:async () => operations.push(["trace"]),
    saveSessionMemo:async () => operations.push(["memo"]),
    saveSessionTags:async () => operations.push(["tags"]),
    saveOsmSplitDraft:async () => { throw new Error("alpha must not call split-plan"); }
  };
  vm.runInNewContext(processSource, context);
  const checkpoints = [];
  await context.processQueuedRecording({
    ownerUserId:7, isPro:true, osmPreview:{}, osmEligible:true, publicationLevel:0,
    sessionId:"active", sessionIds:["paused","active"]
  }, {job:{}, checkpoint:async stage => checkpoints.push(stage)});
  assert.deepEqual(operations.map(call => call[0]), [
    "/api/session/start", "trace", "memo", "tags", "/api/session/end", "/api/session/end"
  ]);
  assert.deepEqual(operations.slice(-2).map(call => call[1]), [
    {sessionId:"paused",publicationLevel:0}, {sessionId:"active",publicationLevel:0}
  ]);
  assert.equal(checkpoints.includes("osm_draft_saved"), false);
})().catch(error => {console.error(error); process.exitCode = 1;});
