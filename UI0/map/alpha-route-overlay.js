"use strict";
(() => {
  if(window.APP_CONFIG?.ENVIRONMENT!=="alpha")return;
  const keyFor=(kind,id)=>kind+":"+id;
  const pointId=id=>/^[1-9]\d{0,17}$/.test(String(id));
  const sessionId=id=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(id));
  const coordinates=value=>Array.isArray(value)&&value.length>=2&&Number.isFinite(value[0])&&Number.isFinite(value[1])
    &&Math.abs(value[0])<=180&&Math.abs(value[1])<=90?[value[1],value[0]]:null;
  function create({map,fetcher,getUserId,isPro,shouldIgnoreTap,openTap,onClear}) {
    const pane=map.createPane("stepbyRoutes");
    pane.style.zIndex="610";
    const layers=L.layerGroup().addTo(map);
    let byRecord=new Map(),generation=0;
    function clear() {
      byRecord=new Map();
      layers.clearLayers();
      onClear?.();
    }
    function render(routes,checked,display) {
      const selected=new Set(checked);
      for(const route of routes) {
        const id=String(route.id);
        if(!selected.has(id)||!pointId(id))continue;
        const descriptor={id,name:String(route.name||""),color:display.color(id,checked)};
        for(const item of route.items||[]) {
          const place=pointId(item.pointId)&&item.geometry?.type==="Point";
          const path=sessionId(item.sessionId)&&item.geometry?.type==="LineString";
          if(!place&&!path)continue;
          const kind=place?"place":"path",itemId=String(place?item.pointId:item.sessionId);
          const coords=place?[coordinates(item.geometry.coordinates)].filter(Boolean)
            :(Array.isArray(item.geometry.coordinates)?item.geometry.coordinates.map(coordinates).filter(Boolean):[]);
          if(!coords.length)continue;
          const key=keyFor(kind,itemId);
          if(!byRecord.has(key))byRecord.set(key,{kind,id:itemId,coords,routes:[]});
          const members=byRecord.get(key).routes;
          if(!members.some(member=>member.id===id))members.push(descriptor);
        }
      }
      for(const record of byRecord.values()) {
        const {kind,id,coords,routes:members}=record;
        const stationary=coords.every(([lat,lng])=>lat===coords[0][0]&&lng===coords[0][1]);
        const overlay={pane:"stepbyRoutes",bubblingMouseEvents:false};
        const bands=members.slice(0,5);
        // 同じ元記録が複数経路に含まれる場合、異なる色の帯を重ね、選択肢は全件表示する。
        bands.forEach((route,index)=>{
          const band=bands.length-index-1;
          const style={...overlay,color:route.color,weight:4+band*4,opacity:.92,interactive:false};
          const layer=stationary?L.circleMarker(coords[0],{...style,radius:(kind==="place"?10:5)+band*3,
            weight:3,fillColor:route.color,fillOpacity:.95}):L.polyline(coords,style);
          layers.addLayer(layer);
        });
        const hit=stationary?L.circleMarker(coords[0],{...overlay,radius:Math.max(16,12+(bands.length-1)*3),stroke:false,fillOpacity:0})
          :L.polyline(coords,{...overlay,weight:Math.max(28,6+(bands.length-1)*4),opacity:0});
        hit.on("click",event=>{
          if(shouldIgnoreTap(event))return;
          if(event.originalEvent)L.DomEvent.stop(event.originalEvent);
          openTap(event,{kind,id});
        });
        layers.addLayer(hit);
      }
    }
    async function refresh() {
      const seq=++generation;
      clear();
      const userId=getUserId(),display=window.StepByRouteDisplay;
      if(!userId||!isPro()||!display)return;
      const checked=display.get(userId).map(String);
      if(!checked.length)return;
      try {
        const response=await fetcher("/api/alpha-sharing/routes",{cache:"no-store"});
        if(!response.ok)return;
        const payload=await response.json();
        if(seq!==generation||userId!==getUserId()||!isPro()||!Array.isArray(payload.routes))return;
        render(payload.routes,checked,display);
      } catch {if(seq===generation)clear();}
    }
    const getRecords=()=>getUserId()&&isPro()?[...byRecord.values()]:[];
    return {refresh,getRecords};
  }
  window.StepByAlphaRouteOverlay={create};
})();
