"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const {test}=require("node:test");
const source=fs.readFileSync("UI0/map/alpha-route-overlay.js","utf8");

function setup({mode="alpha",isPro=true}={}) {
  const model={userId:17,isPro,status:200,routes:[],calls:[],layers:[],actions:[]};
  const window={
    APP_CONFIG:{ENVIRONMENT:mode},
    StepByRouteDisplay:{
      color:id=>({"1":"#880044","2":"#004d98"})[id]||"#277766",
    }
  };
  const layer=(coords,options)=>({coords,options,on(type,handler){this[type]=handler;return this;}});
  const L={
    layerGroup:()=>({addTo(){return this;},clearLayers(){model.layers.length=0;},addLayer(item){model.layers.push(item);}}),
    circleMarker:layer,polyline:layer,marker:layer,divIcon:options=>options,
    DomEvent:{stop(){}},
    popup:()=>({setLatLng(){return this;},setContent(value){model.content=value;return this;},openOn(){return this;}})
  };
  const document={createElement:tag=>({tag,style:{},children:[],setAttribute(){},append(child){this.children.push(child);}})};
  vm.runInNewContext(source,{window,L,document});
  const overlay=window.StepByAlphaRouteOverlay?.create({
    map:{createPane:()=>({style:{}}),closePopup(){}},
    fetcher:async(path,options)=>{
      model.calls.push({path,options});
      return {ok:model.status===200,json:async()=>({routes:model.routes})};
    },
    getUserId:()=>model.userId,
    isPro:()=>model.isPro,
    shouldIgnoreTap:()=>false,
    openTap:(event,exact)=>model.actions.push([exact.kind,exact.id]),
  });
  return {overlay,model};
}

test("alpha map fetches checked routes from the server only for a verified user in PRO mode",async()=>{
  assert.equal(setup({mode:"production"}).overlay,undefined);
  const {overlay,model}=setup();
  await overlay.refresh();
  assert.equal(model.calls.length,1);
  assert.equal(model.layers.length,0);
  model.isPro=false;
  await overlay.refresh();
  assert.equal(model.calls.length,1);
  model.userId=null;model.isPro=true;
  await overlay.refresh();
  assert.equal(model.calls.length,1);
});

test("checked routes color authorized items and yield one record with both matching routes",async()=>{
  const {overlay,model}=setup();
  const sharedPoint={pointId:"32",geometry:{type:"Point",coordinates:[133,34]}};
  const path={sessionId:"c8d9e806-1fdf-4b43-a0f4-2d41f28e756f",geometry:{type:"LineString",coordinates:[[133,34],[133.01,34]]}};
  const stationary={sessionId:"52ba9dac-2d88-4fe5-ab7e-00d33fb27dba",geometry:{type:"LineString",coordinates:[[133,34],[133,34]]}};
  model.routes=[
    {id:"2",showOnMap:true,name:"経路B",items:[sharedPoint,sharedPoint]},
    {id:"1",showOnMap:true,name:"経路A",items:[sharedPoint,path,stationary,{pointId:"33",geometry:null}]},
    {id:"3",name:"未チェック",items:[{pointId:"34",geometry:sharedPoint.geometry}]},
  ];
  await overlay.refresh();
  assert.equal(model.calls[0].path,"/api/alpha-sharing/routes?display=1");
  assert.equal(model.calls[0].options.cache,"no-store");
  assert.equal(model.layers.length,6);
  const [pin,line,dot]=model.layers.filter(layer=>layer.options.icon||layer.options.interactive===false);
  assert.equal(pin.options.icon.className,"road-info-pin-icon");
  assert.equal(pin.options.icon.html.className,"road-info-pin-shape");
  assert.equal(pin.options.icon.html.style.backgroundColor,"#004d98");
  assert.deepEqual(Array.from(pin.options.icon.iconAnchor),[15,34]);
  assert.equal(line.options.weight,4);
  assert.equal(line.options.color,"#880044");
  assert.equal(dot.options.radius,2);
  assert.equal(dot.options.stroke,false);
  const records=overlay.getRecords();
  assert.deepEqual(Array.from(records,record=>record.id),["32",path.sessionId,stationary.sessionId]);
  assert.deepEqual(Array.from(records[0].routes,route=>route.id),["2","1"]);
  pin.click({latlng:{lat:34,lng:133}});
  assert.deepEqual(model.actions,[["place","32"]]);
  model.status=401;
  await overlay.refresh();
  assert.equal(model.layers.length,0);
  assert.equal(overlay.getRecords().length,0);
});

test("nearby map tap offers each original and each checked route once, plus posting",()=>{
  const mapCode=fs.readFileSync("UI0/map/map.js","utf8");
  const start=mapCode.indexOf("const ALPHA_TAP_ACTIONS");
  const end=mapCode.indexOf("// 地図タップ時：",start);
  const helper=fs.readFileSync("UI0/route-display.js","utf8");
  const clicks=[],ordinaryPath={kind:"path",id:"path",label:"点字ブロック",coords:[[0,-50],[0,50]],open:()=>clicks.push("path")};
  const ordinaryPlace={kind:"place",id:"1",coords:[[17,0]],open:()=>clicks.push("place")};
  const farPlace={kind:"place",id:"2",coords:[[25,0]],open:()=>clicks.push("far")};
  const route={id:"9",name:"近くの経路",color:"#880044"};
  let popupContent,zoom=17;
  const window={APP_CONFIG:{ENVIRONMENT:"alpha"},location:{assign:url=>clicks.push(url)}};
  const project=value=>Array.isArray(value)?{x:value[1],y:value[0]}:{x:value.lng,y:value.lat};
  const context={window,URLSearchParams,
    shouldIgnoreMapTap:()=>false,
    map:{latLngToContainerPoint:project,closePopup(){},getZoom:()=>zoom,
      setView:(point,level)=>{zoom=level;clicks.push([Array.from(point),level]);}},
    getCurrentLanguage:()=>"ja",
    getMapTapPopupText:()=>({lat:"緯度",lng:"経度",postRoad:"新しい地点情報の投稿"}),
    alphaRouteOverlay:{getRecords:()=>[{...ordinaryPath,routes:[route]},{...ordinaryPlace,routes:[route]}]},
    osmTactileMarkers:[],allRecordsMarkers:[{stepByTapRecord:ordinaryPath}],
    roadInfoMarkers:[{stepByTapRecord:ordinaryPlace},{stepByTapRecord:farPlace}],
    alphaMapTapPopup:null,AppPath:{toApp:path=>path},saveMapReturnCache(){},
    document:{createElement:()=>({children:[],style:{},append(child){this.children.push(child);child.parent=this;},
      replaceWith(...nodes){this.parent.children.splice(this.parent.children.indexOf(this),1,...nodes);},focus(){},
      addEventListener(_type,click){this.click=click;}})},
    L:{DomEvent:{disableScrollPropagation(){}},popup:()=>({
      setLatLng(){return this;},setContent(value){popupContent=value;return this;},openOn(){return this;},update(){}
    })}
  };
  vm.runInNewContext(helper,context);
  vm.runInNewContext(mapCode.slice(start,end),context);
  assert.equal(vm.runInNewContext("openAlphaMapTap({latlng:{lat:0,lng:0}})",context),true);
  assert.deepEqual(popupContent.children.map(child=>child.textContent),[
    "表示する内容を選ぶ","経路「近くの経路」を編集","点字ブロックの情報の詳細","この地点情報の詳細","新しい地点情報の投稿",
  ]);
  assert.equal(popupContent.children[1].style.borderInlineStart,undefined);
  popupContent.children.slice(1).forEach(child=>child.click());
  assert.deepEqual(clicks,["/route/Index.html?routeId=9","path","place","/post_road/Index.html?lat=0&lng=0"]);
  for(const [lat,lng] of [[0,0],[1000,1000]]){
    zoom=7;
    vm.runInNewContext("openAlphaMapTap({latlng:{lat:"+lat+",lng:"+lng+"}})",context);
    assert.deepEqual(popupContent.children.map(child=>child.textContent),["地図を拡大してください","この場所を拡大"]);
  }
  context.roadInfoMarkers.push({stepByTapRecord:{...ordinaryPlace,id:"3",label:"信号機",coords:[[5,0]]}});
  zoom=14;
  vm.runInNewContext("openAlphaMapTap({latlng:{lat:0,lng:0}})",context);
  assert.deepEqual(popupContent.children.map(child=>child.textContent),["地図を拡大してください","この場所を拡大"]);
  popupContent.children[1].click();
  assert.deepEqual(clicks.at(-1),[[0,0],17]);
  vm.runInNewContext("openAlphaMapTap({latlng:{lat:0,lng:0}})",context);
  assert.deepEqual(popupContent.children.map(child=>child.textContent),[
    "表示する内容を選ぶ","経路「近くの経路」を編集","点字ブロックの情報の詳細","この地点情報の詳細：信号機","ほか1件を表示","新しい地点情報の投稿",
  ]);
  popupContent.children[4].click();
  assert.equal(popupContent.children[4].textContent,"この地点情報の詳細");
});
