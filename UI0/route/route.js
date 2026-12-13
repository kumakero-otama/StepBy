"use strict";
(() => {
  const byId=id=>document.getElementById(id);
  const status=byId("route-status");
  const form=byId("route-form"),actions=byId("route-actions"),name=byId("route-name");
  const dialog=byId("route-share-dialog"), picker=byId("route-share-picker");
  const save=byId("route-share-save"),cancel=byId("route-share-cancel"),share=byId("route-share");
  const dialogStatus=byId("route-share-status");
  const saveStatus=byId("route-save-status"),retry=byId("route-save-retry");
  if(typeof ResizeObserver==="function"){
    new ResizeObserver(()=>{
      if(!actions.hidden)document.documentElement.style.setProperty("--route-footer-height",actions.offsetHeight+"px");
    }).observe(actions);
  }
  const selected=new Map();
  const selectionRows=new Map();
  const thumbnailMounts=new WeakMap();
  const palette={inactive:"#647078",active:"#c52232"};
  const tileUrl="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
  const thumbnailObserver=typeof IntersectionObserver==="function"?new IntersectionObserver(entries=>{
    for(const entry of entries) {
      if(!entry.isIntersecting)continue;
      thumbnailObserver.unobserve(entry.target);
      thumbnailMounts.get(entry.target)?.();
      thumbnailMounts.delete(entry.target);
    }
  }):null;
  const pinIcon=()=>L.divIcon({
    className:"route-place-icon",
    html:'<span class="route-place-pin" aria-hidden="true"></span>',
    iconSize:[30,36],iconAnchor:[15,34]
  });
  const api="/api/alpha-sharing/";
  async function request(path,body) {
    const response=await window.AuthToken.authFetch(path,body ? {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
    } : {cache:"no-store"});
    if(!response.ok) {
      const failure=await response.json().catch(()=>({}));
      throw new Error(failure.error || `status_${response.status}`);
    }
    return response.json();
  }
  function pathCoordinates(row) {
    try {
      const geometry=typeof row.geom_geojson==="string"?JSON.parse(row.geom_geojson):row.geom_geojson;
      return geometry.type==="LineString" ? geometry.coordinates
        .filter(coordinate=>Array.isArray(coordinate)&&coordinate.every(Number.isFinite))
        .map(([lon,lat])=>[lat,lon]) : [];
    } catch {return [];}
  }
  function formatDate(value) {
    const date=new Date(value || "");
    return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("ja-JP",{dateStyle:"medium",timeStyle:"short"}).format(date) : "";
  }
  function thumbnail(record) {
    const ns="http://www.w3.org/2000/svg";
    const svg=document.createElementNS(ns,"svg");
    svg.setAttribute("viewBox","0 0 64 48");
    svg.setAttribute("aria-hidden","true");
    svg.classList.add("route-thumb-fallback");
    const coords=record.coords;
    if(record.kind==="place") {
      const pin=document.createElementNS(ns,"path");
      pin.setAttribute("d","M32 39C28 34 21 27 21 20a11 11 0 0 1 22 0c0 7-7 14-11 19Z");
      pin.setAttribute("fill",palette.active);svg.append(pin);
    } else if(coords.every(p=>p[0]===coords[0][0]&&p[1]===coords[0][1])) {
      const dot=document.createElementNS(ns,"circle");
      dot.setAttribute("cx","32");dot.setAttribute("cy","24");dot.setAttribute("r","3");
      dot.setAttribute("fill",palette.active);svg.append(dot);
    } else {
      const lats=coords.map(p=>p[0]), lons=coords.map(p=>p[1]);
      const minLat=Math.min(...lats),minLon=Math.min(...lons);
      const w=(Math.max(...lons)-minLon)||1,h=(Math.max(...lats)-minLat)||1;
      const line=document.createElementNS(ns,"polyline");
      line.setAttribute("points",coords.map(([lat,lon])=>`${8+48*(lon-minLon)/w},${40-32*(lat-minLat)/h}`).join(" "));
      line.setAttribute("fill","none");line.setAttribute("stroke",palette.active);line.setAttribute("stroke-width","4");
      line.setAttribute("stroke-linecap","round");line.setAttribute("stroke-linejoin","round");svg.append(line);
    }
    return svg;
  }
  function makeMapThumbnail(record) {
    const preview=document.createElement("div"),container=document.createElement("div");
    preview.className="route-thumb";
    preview.setAttribute("aria-hidden","true");
    container.className="route-thumb-map";
    preview.append(thumbnail(record),container);
    let map;
    const mount=()=>{
      const options={zoomControl:false,attributionControl:false,dragging:false,keyboard:false,
        scrollWheelZoom:false,doubleClickZoom:false,boxZoom:false,touchZoom:false,zoomAnimation:false};
      map=L.map(container,options);
      const stationary=record.coords.every(([lat,lng])=>lat===record.coords[0][0]&&lng===record.coords[0][1]);
      if(stationary)map.setView(record.coords[0],18);
      else map.fitBounds(record.coords,{padding:[10,10],maxZoom:18});
      const tiles=L.tileLayer(tileUrl,{maxZoom:19,keepBuffer:0});
      tiles.once("tileload",()=>preview.classList.add("has-map"));
      tiles.addTo(map);
      const style={color:palette.active,interactive:false};
      const layer=record.kind==="place"?L.marker(record.coords[0],{icon:pinIcon(),interactive:false,keyboard:false})
        : stationary?L.circleMarker(record.coords[0],{...style,radius:3,fillOpacity:1})
        : L.polyline(record.coords,{...style,weight:4});
      layer.addTo(map);
      if(record.kind==="place")layer.getElement()?.style.setProperty("--route-pin-color",palette.active);
    };
    return {preview,start(){
      if(thumbnailObserver){thumbnailMounts.set(preview,mount);thumbnailObserver.observe(preview);}
      else mount();
    },remove(){
      thumbnailObserver?.unobserve(preview);
      thumbnailMounts.delete(preview);
      map?.remove();
    }};
  }
  function paint(record) {
    const active=selected.has(record.key);
    const color=active?palette.active:palette.inactive;
    const node=record.layer.getElement();
    if(record.kind==="place") node?.style.setProperty("--route-pin-color",color);
    else record.layer.setStyle({color,fillColor:color});
    node?.setAttribute("aria-pressed",String(active));
  }
  function updateSelection() {
    const list=byId("route-items");
    byId("route-items-empty").hidden=selected.size>0;
    byId("route-thumb-attribution").hidden=!selected.size;
    byId("route-item-count").textContent=selected.size?`（${selected.size}件）`:"";
    for(const [key,{row,preview}] of selectionRows) {
      if(selected.has(key))continue;
      preview.remove();
      row.remove();
      selectionRows.delete(key);
    }
    for(const record of selected.values()) {
      if(selectionRows.has(record.key))continue;
      const row=document.createElement("li"),copy=document.createElement("div");
      copy.className="route-item-copy";
      const title=document.createElement("strong"),detail=document.createElement("small");
      title.textContent=record.title;
      detail.textContent=[record.mine?"自分の記録":"共有された記録",formatDate(record.createdAt)].filter(Boolean).join(" · ");
      copy.append(title,detail);
      const remove=document.createElement("button");
      remove.type="button";remove.className="route-remove";remove.textContent="外す";
      remove.setAttribute("aria-label",record.title+"を外す");
      remove.onclick=()=>toggle(record);
      const preview=makeMapThumbnail(record);
      row.append(preview.preview,copy,remove);
      list.append(row);
      selectionRows.set(record.key,{row,preview});
      preview.start();
    }
  }
  function toggle(record) {
    if(selected.has(record.key)) selected.delete(record.key);
    else if(selected.size<100)selected.set(record.key,record);
    else {status.textContent="選択できるのは100件までです。";return;}
    paint(record);updateSelection();scheduleSave();
  }
  let routeId=null,lastSaved="",pending=Promise.resolve(),timer;
  function snapshot(){
    return {name:name.value.trim(),items:[...selected.values()].map(record=>record.ref)};
  }
  function saveRoute(recipientIds) {
    clearTimeout(timer);
    pending=pending.then(async()=>{
      const draft=snapshot(),key=JSON.stringify(draft);
      if(!draft.name||!draft.items.length){
        saveStatus.textContent=routeId?"経路名と地図情報が必要です。最後に保存した内容は保持されています。":"経路名を入力し、地図情報を選ぶと自動保存されます。";
        return false;
      }
      if(!recipientIds&&key===lastSaved)return true;
      retry.hidden=true;
      saveStatus.textContent="自動保存中…";
      try {
        const result=await request(api+"routes",{action:routeId?"update":"create",...(routeId?{routeId}:{}),
          ...draft,...(recipientIds?{recipientIds}:{})});
        routeId=result.id;
        lastSaved=key;
        if(JSON.stringify(snapshot())===key)saveStatus.textContent="経路をアプリに保存しました（自動保存）";
        return true;
      } catch(error){
        saveStatus.textContent=key===lastSaved?"経路はアプリに保存済みです。":"経路を自動保存できませんでした。";
        retry.hidden=key===lastSaved;
        if(recipientIds)throw error;
        return false;
      }
    },()=>false);
    const result=pending;
    pending=result.catch(()=>false);
    return result;
  }
  function scheduleSave() {
    retry.hidden=true;
    saveStatus.textContent="変更を確認しています…";
    clearTimeout(timer);
    timer=setTimeout(()=>void saveRoute(),450);
  }
  name.addEventListener("input",scheduleSave);
  name.addEventListener("change",()=>void saveRoute());
  retry.onclick=()=>void saveRoute();
  window.addEventListener("beforeunload",event=>{
    const draft=snapshot();
    if(draft.name&&draft.items.length&&JSON.stringify(draft)!==lastSaved){
      event.preventDefault();event.returnValue="";
    }
  });
  let recipients=new Set();
  share.onclick=()=>{
    if(!name.value.trim()){name.value="";name.reportValidity();return;}
    if(!selected.size){status.textContent="地図から経路に含める情報を選んでください。";return;}
    recipients=new Set();
    save.disabled=true;
    dialogStatus.textContent="";
    picker.replaceChildren(window.StepBySharingControls.recipientSearch({
      saved:true,onSelect:user=>{
        if(recipients.size>=30)throw Error();
        recipients.add(String(user.id));
        save.disabled=false;
      },onRemove:user=>{recipients.delete(String(user.id));save.disabled=!recipients.size;}
    }));
    dialog.showModal();
  };
  cancel.onclick=()=>dialog.close();
  save.onclick=async()=>{
    save.disabled=cancel.disabled=true;
    picker.inert=true;
    try {
      if(!await saveRoute([...recipients]))return;
      dialog.close();
      status.textContent="選んだユーザーに経路を共有しました。";
    } catch(error) {
      dialogStatus.textContent=error.message==="route_recipient_unavailable"
        ?"共有できないユーザーが含まれています。共有先を見直してください。"
        :"経路を保存できませんでした。もう一度お試しください。";
    } finally {picker.inert=false;save.disabled=cancel.disabled=false;}
  };
  dialog.addEventListener("cancel",event=>{if(cancel.disabled)event.preventDefault();});
  async function init() {
    if(window.APP_CONFIG?.ENVIRONMENT!=="alpha"){status.textContent="経路情報作成はα版の機能です。";return;}
    try {
      const defaults=await request(api+"defaults");
      if(!defaults.is_pro){status.textContent="経路情報作成はフルモードで利用できます。";return;}
      const [paths,places,me]=await Promise.all([
        request("/api/records?mine=1&visibility=with-private"),
        request("/api/road-info?routeSources=1"),
        request("/auth/me")
      ]);
      const owned=id=>String(id)===String(me.user?.userId);
      const records=[
        ...paths.paths.map(row=>({key:"path:"+row.session_id,kind:"path",ref:{sessionId:row.session_id},
          coords:pathCoordinates(row),title:row.tags?.join("・")||"道情報",createdAt:row.created_at,mine:owned(row.user_id)})),
        ...places.points.map(row=>({key:"place:"+row.id,kind:"place",ref:{pointId:String(row.id)},
          coords:[[row.lat,row.lng]],title:row.tags?.join("・")||"地点情報",createdAt:row.createdAt,mine:owned(row.createdBy)}))
      ].filter(record=>record.coords.length&&record.coords.every(([lat,lng])=>Number.isFinite(lat)&&Number.isFinite(lng)));
      const unique=new Map(records.map(record=>[record.key,record]));
      form.hidden=actions.hidden=false;
      const map=L.map("route-map",{preferCanvas:false}).setView([34.665,133.918],15);
      L.tileLayer(tileUrl,{maxZoom:19,attribution:"&copy; OpenStreetMap contributors"}).addTo(map);
      const bounds=L.latLngBounds([]);
      for(const record of unique.values()) {
        const isLine=record.kind==="path"&&record.coords.some(([lat,lng])=>lat!==record.coords[0][0]||lng!==record.coords[0][1]);
        const options={color:palette.inactive,fillColor:palette.inactive,bubblingMouseEvents:false};
        record.layer=(record.kind==="place"
          ? L.marker(record.coords[0],{icon:pinIcon(),keyboard:false,bubblingMouseEvents:false})
          : isLine ? L.polyline(record.coords,{...options,weight:5})
          : L.circleMarker(record.coords[0],{...options,radius:3,weight:0,fillOpacity:1})).addTo(map);
        record.layer.on("click",()=>toggle(record));
        const node=record.layer.getElement();
        if(node) {
          node.setAttribute("tabindex","0");node.setAttribute("role","button");node.setAttribute("aria-label",record.title);
          node.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();toggle(record);}});
        }
        paint(record);record.coords.forEach(coordinate=>bounds.extend(coordinate));
      }
      if(bounds.isValid())map.fitBounds(bounds,{padding:[22,22],maxZoom:17});
      status.textContent=unique.size?"":"経路に追加できる道情報・地点情報はまだありません。";
    } catch {status.textContent="地図情報を取得できませんでした。画面を再読み込みしてください。";}
  }
  void init();
})();
