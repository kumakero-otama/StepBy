const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const source = readFileSync(require("node:path").join(__dirname, "../UI0/pwa.js"), "utf8");

function start(page, isPro, environment = "alpha") {
  let nav, resolve, requests = 0;
  const pending = new Promise(done => { resolve = done; });
  const badge = {style:{}};
  const actions = {
    querySelector: selector => selector === ".alpha-route-nav" ? nav : {before: value => { nav = value; }},
    classList:new Set(),
  };
  actions.classList.remove = actions.classList.delete;
  actions.classList.contains = actions.classList.has;
  const window = {
    APP_CONFIG:{ENVIRONMENT:environment},
    localStorage:{getItem:key => key === "access_token.v1" ? "token" : JSON.stringify({isPro}),setItem(){}},
    AuthToken:{authFetch(){ requests++; return pending; }},
  };
  const document = {
    readyState:"complete",
    documentElement:{lang:"ja"},
    querySelector: selector => selector.endsWith("title") ? (page.startsWith("map/")?null:{querySelector:()=>badge}) : actions,
    createElement:()=>({
      classList:new Set(),attrs:{},setAttribute(key,value){ this.attrs[key]=value; },
      append(){},remove(){ nav=undefined; },
    }),
  };
  runInNewContext(source,{window,document,location:{pathname:"/StepBy/UI0/"+page},navigator:{}});
  return {nav:()=>nav,requests,async finish(isPro){
    resolve({ok:true,json:async()=>({isPro})});
    await new Promise(setImmediate);
  }};
}

test("alpha PRO route icon renders before the API, and uses the standard current-page style", async () => {
  const route = start("route/Index.html",true);
  const icon = route.nav();
  assert.equal(route.requests,1);
  assert.ok(icon.classList.has("is-current"));
  assert.equal(icon.attrs["aria-current"],"page");
  await route.finish(true);
  assert.equal(route.nav(),icon);
  const map = start("map/Index.html",true);
  assert.ok(!map.nav().classList.has("is-current"));
  await map.finish(false);
  assert.equal(map.nav(),undefined);
});

test("normal mode and production do not receive the alpha route button", async () => {
  const normal = start("map/Index.html",false);
  assert.equal(normal.nav(),undefined);
  await normal.finish(false);
  assert.equal(normal.nav(),undefined);
  const production = start("map/Index.html",true,"production");
  await production.finish(true);
  assert.equal(production.nav(),undefined);
});
