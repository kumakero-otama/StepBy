"use strict";
(() => {
  const byId=id=>document.getElementById(id);
  const status=byId("route-status");
  const form=byId("route-form"),actions=byId("route-actions"),name=byId("route-name");
  const dialog=byId("route-share-dialog"), picker=byId("route-share-picker");
  const save=byId("route-share-save"),cancel=byId("route-share-cancel"),share=byId("route-share");
  const dialogStatus=byId("route-share-status");
  const saveStatus=byId("route-save-status"),retry=byId("route-save-retry");
  const library=byId("route-library"),libraryList=byId("route-library-list");
  const libraryStatus=byId("route-library-status"),edit=byId("route-edit");
  const libraryPreviews=[];
  const displayChoices=new Map();
  let currentUserId;
  const sources=new Map();
  const routeOnlyLayers=new Set();
  let mainMap, activeRoute=null, itemsLocked=false, switching=false, deleting=false;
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
    preview.append(thumbnail(record.segments?.[0]||record),container);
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
      const layer=record.segments?L.featureGroup(record.segments.map(segment=>{
        if(segment.kind==="place")return L.marker(segment.coords[0],{icon:pinIcon(),interactive:false,keyboard:false});
        return segment.coords.every(p=>p[0]===segment.coords[0][0]&&p[1]===segment.coords[0][1])
          ?L.circleMarker(segment.coords[0],{...style,radius:3,fillOpacity:1})
          :L.polyline(segment.coords,{...style,weight:3});
      })):record.kind==="place"?L.marker(record.coords[0],{icon:pinIcon(),interactive:false,keyboard:false})
        : stationary?L.circleMarker(record.coords[0],{...style,radius:3,fillOpacity:1})
        : L.polyline(record.coords,{...style,weight:4});
      layer.addTo(map);
      if(record.segments)layer.eachLayer(item=>item.getElement()?.style.setProperty("--route-pin-color",palette.active));
      else if(record.kind==="place")layer.getElement()?.style.setProperty("--route-pin-color",palette.active);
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
      remove.disabled=itemsLocked;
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
    if(itemsLocked){status.textContent="閲覧できない元記録を含むため、経路名のみ変更できます。";return;}
    if(selected.has(record.key)) selected.delete(record.key);
    else if(selected.size<100){
      if(activeRoute&&!activeRoute.canManage&&record.kind==="path"&&record.mine){
        const owner=activeRoute.ownerName||"経路のオーナー";
        if(!window.confirm(`この道情報を元の経路に追加します。必要に応じて ${owner} に道情報そのものも個別共有されます。全体への公開範囲は変わりません。よろしいですか？`))return;
      }
      selected.set(record.key,record);
    }
    else {status.textContent="選択できるのは100件までです。";return;}
    paint(record);updateSelection();scheduleSave();
  }
  let routeId=null,lastSaved="",pending=Promise.resolve(),timer;
  function snapshot(){
    return {name:name.value.trim(),items:[...selected.values()].map(record=>record.ref)};
  }
  function validDraft(draft) {return Boolean(draft.name&&(draft.items.length||routeId&&itemsLocked));}
  function saveRoute(recipientIds) {
    clearTimeout(timer);
    pending=pending.then(async()=>{
      const draft=snapshot(),key=JSON.stringify(draft);
      if(!validDraft(draft)){
        saveStatus.textContent=routeId?"経路名と地図情報が必要です。最後に保存した内容は保持されています。":"経路名を入力し、地図情報を選ぶと自動保存されます。";
        return false;
      }
      if(!recipientIds&&key===lastSaved)return true;
      retry.hidden=true;
      saveStatus.textContent="自動保存中…";
      try {
        const previous=lastSaved&&JSON.parse(lastSaved);
        const itemsChanged=!routeId||JSON.stringify(previous?.items)!==JSON.stringify(draft.items);
        const result=await request(api+"routes",{action:routeId?"update":"create",...(routeId?{routeId}:{}),
          name:draft.name,...(!itemsLocked&&itemsChanged?{items:draft.items}:{}),
          ...(recipientIds?routeId?{replaceRecipientIds:recipientIds}:{recipientIds}:{})});
        routeId=result.id;
        lastSaved=key;
        if(JSON.stringify(snapshot())===key)saveStatus.textContent="経路をアプリに保存しました（自動保存）";
        return true;
      } catch(error){
        saveStatus.textContent=error.message==="route_item_not_visible_to_owner"
          ?"元の経路のオーナーにこの記録を共有できないため、変更は保存していません。記録を外すか、コピーして新規作成してください。"
          :key===lastSaved?"経路はアプリに保存済みです。":"経路を自動保存できませんでした。";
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
    if(validDraft(draft)&&JSON.stringify(draft)!==lastSaved){
      event.preventDefault();event.returnValue="";
    }
  });
  function recordFor(item) {
    const kind=item.sessionId?"path":"place",id=item.sessionId||item.pointId;
    const key=kind+":"+id;
    if(sources.has(key))return sources.get(key);
    const coords=kind==="path"?pathCoordinates({geom_geojson:item.geometry})
      :item.geometry?.type==="Point"?[[item.geometry.coordinates[1],item.geometry.coordinates[0]]]:[];
    if(!coords.length||!coords.every(([lat,lng])=>Number.isFinite(lat)&&Number.isFinite(lng)))return null;
    return {key,kind,coords,ref:item.sessionId?{sessionId:id}:{pointId:id},
      title:kind==="path"?"道情報":"地点情報",createdAt:item.createdAt,mine:item.mine,routeOnly:true};
  }
  async function switchRoute(route,{copy=false}={}) {
    if(switching||deleting)return;
    switching=true;
    libraryList.inert=true;
    byId("route-new").disabled=true;
    try {
      const draft=snapshot(),dirty=JSON.stringify(draft)!==lastSaved;
      if(copy&&String(routeId)===String(route.id)){
        clearTimeout(timer);
        await pending;
        const current=[...selected.values()];
        route={...route,name:draft.name||route.name,hasHiddenItems:itemsLocked,items:current.map(record=>({...record.ref,createdAt:record.createdAt,mine:record.mine,
          geometry:record.kind==="place"?{type:"Point",coordinates:[record.coords[0][1],record.coords[0][0]]}
            :{type:"LineString",coordinates:record.coords.map(([lat,lng])=>[lng,lat])}}))};
      } else if(dirty&&validDraft(draft)){
        if(!await saveRoute()){libraryStatus.textContent="今の経路を保存してから切り替えてください。";return;}
      } else if(dirty&&(draft.name||draft.items.length||routeId)&&
          !window.confirm("保存されていない入力を取り消して切り替えますか？"))return;
      if(copy){
        const available=route.items.map(recordFor).filter(Boolean);
        if(!available.length){libraryStatus.textContent="コピーできる元記録がありません。";return;}
        if((route.hasHiddenItems||available.length!==route.items.length)&&
          !window.confirm("閲覧できる記録だけをコピーします。よろしいですか？"))return;
      }
      loadRoute(route,{copy});
      if(library.open)library.close();
      if(copy&&await saveRoute()){
        status.textContent=`経路「${route.name}」のコピーを作成しました。コピーは自分だけに表示されます。`;
      }
    } finally {switching=libraryList.inert=byId("route-new").disabled=false;}
  }
  function loadRoute(route,{copy=false}={}) {
      clearTimeout(timer);
      const old=[...selected.values()];
      selected.clear();
      for(const record of routeOnlyLayers)record.layer.remove();
      routeOnlyLayers.clear();
      for(const record of old)if(!record.routeOnly)paint(record);
      itemsLocked=false;
      updateSelection();
      activeRoute=copy?null:route;
      routeId=copy?null:route?.id||null;
      name.value=copy?`${route.name.slice(0,92)}（コピー）`:route?.name||"";
      const records=(route?.items||[]).map(recordFor).filter(Boolean);
      itemsLocked=!copy&&Boolean(route?.hasHiddenItems||records.length!==(route?.items.length||0));
      for(const record of records){
        if(record.routeOnly){addSourceLayer(record);routeOnlyLayers.add(record);}
        selected.set(record.key,record);paint(record);
      }
      updateSelection();
      lastSaved=copy?"":JSON.stringify(snapshot());
      retry.hidden=true;
      share.hidden=false;
      status.textContent=itemsLocked?"閲覧できない元記録を含むため、経路名のみ変更できます。"
        :!copy&&route&&!route.canManage?"元の経路を共同編集しています。自分の道情報を追加すると、必要に応じてオーナーにも個別共有されます。":"";
      saveStatus.textContent=route?"保存済みの経路を編集中です。変更は自動保存されます。":"経路名を入力し、地図情報を選ぶと自動保存されます。";
      if(records.length)mainMap.fitBounds(records.flatMap(record=>record.coords),{padding:[22,22],maxZoom:17});
  }
  async function deleteRoute(route,row,preview) {
    if(!route.canManage||deleting||switching)return;
    if(!window.confirm(`「${route.name}」を削除しますか？共有相手からも見えなくなります。元の道情報・地点情報は削除されません。`))return;
    const close=byId("route-library-close"),create=byId("route-new");
    deleting=libraryList.inert=close.disabled=create.disabled=true;
    const editing=()=>String(routeId)===String(route.id);
    if(editing())clearTimeout(timer);
    libraryStatus.textContent="経路を削除しています…";
    try {
      if(editing())await pending;
      await request(api+"routes",{action:"delete",routeId:route.id});
      displayChoices.delete(String(route.id));
      window.StepByRouteDisplay?.notify(currentUserId);
      if(editing())loadRoute(null);
      if(preview){
        preview.remove();
        const index=libraryPreviews.indexOf(preview);
        if(index>=0)libraryPreviews.splice(index,1);
      }
      row.remove();
      updateDisplayChecks();
      byId("route-library-attribution").hidden=!libraryPreviews.length;
      libraryStatus.textContent=libraryList.children.length?"経路を削除しました。":"経路を削除しました。表示できる経路はありません。";
    } catch {
      libraryStatus.textContent="経路を削除できませんでした。もう一度お試しください。";
      if(editing()&&JSON.stringify(snapshot())!==lastSaved)scheduleSave();
    } finally {
      deleting=libraryList.inert=close.disabled=create.disabled=false;
      if(!row.isConnected)close.focus();
    }
  }
  function updateDisplayChecks(){
    const display=window.StepByRouteDisplay;
    const ids=[...displayChoices].filter(([,enabled])=>enabled).map(([id])=>id);
    for(const control of libraryList.querySelectorAll(".route-library-display")){
      const id=control.dataset.routeId,checked=ids.includes(id);
      control.querySelector("input").checked=checked;
      control.querySelector(".route-library-display-swatch").hidden=!checked;
      if(checked)control.style.setProperty("--route-display-color",display.color(id,ids));
    }
  }
  edit.onclick=async()=>{
    libraryList.replaceChildren();
    libraryStatus.textContent="経路を読み込んでいます…";
    byId("route-library-attribution").hidden=true;
    library.showModal();
    try {
      const {routes}=await request(api+"routes");
      if(!library.open)return;
      displayChoices.clear();
      for(const route of routes)displayChoices.set(String(route.id),route.showOnMap===true);
      libraryStatus.textContent=routes.length?"":"作成・共有された経路はまだありません。";
      for(const route of routes){
        const row=document.createElement("li"),button=document.createElement("button");
        row.className="route-library-entry";
        button.type="button";button.className="route-library-row";button.onclick=()=>void switchRoute(route);
        const segments=route.items.map(recordFor).filter(Boolean);
        let small;
        if(segments.length){
          small=makeMapThumbnail({kind:"path",coords:segments.flatMap(record=>record.coords),segments});
          libraryPreviews.push(small);button.append(small.preview);
          byId("route-library-attribution").hidden=false;
        }
        const copy=document.createElement("span"),title=document.createElement("strong");
        copy.className="route-item-copy";title.textContent=route.name;
        const date=document.createElement("small");
        date.textContent=formatDate(route.createdAt)||"作成日時不明";
        const owner=document.createElement("small");owner.className="route-library-owner";
        owner.textContent="オーナー："+(route.ownerName||(route.canManage?"自分":"共有元のユーザー"));
        copy.append(title,date,owner);button.append(copy);row.append(button);
        const display=window.StepByRouteDisplay;
        if(display&&currentUserId){
          const label=document.createElement("label"),check=document.createElement("input"),caption=document.createElement("span");
          const swatch=document.createElement("span");
          label.className="route-library-display";label.dataset.routeId=String(route.id);
          check.type="checkbox";check.setAttribute("aria-label",`「${route.name}」をマップに表示`);
          caption.textContent="マップに表示";
          swatch.className="route-library-display-swatch";swatch.setAttribute("aria-hidden","true");swatch.hidden=true;
          label.append(check,caption,swatch);
          check.onchange=async()=>{
            const enabled=check.checked;
            check.disabled=true;
            try{
              await request(api+"routes",{action:"set-display",routeId:route.id,enabled});
              displayChoices.set(String(route.id),enabled);
              libraryStatus.textContent="";
              display.notify(currentUserId);
            }catch{libraryStatus.textContent="表示設定を保存できませんでした。";}
            finally{check.disabled=false;updateDisplayChecks();}
          };
          row.append(label);
        }
        const copyButton=document.createElement("button");
        copyButton.type="button";
        copyButton.className="route-library-copy";
        copyButton.title="コピーして新規作成";
        copyButton.setAttribute("aria-label",`「${route.name}」をコピーして新規作成`);
        const copyIcon=document.createElement("img");
        copyIcon.src="../assets/buttons/route_copy_green.png";
        copyIcon.alt="";
        copyButton.append(copyIcon);
        copyButton.onclick=()=>void switchRoute(route,{copy:true});
        row.append(copyButton);
        if(route.canManage){
          const remove=document.createElement("button");
          remove.type="button";remove.className="route-library-delete";
          remove.setAttribute("aria-label",`「${route.name}」を削除`);
          remove.title="経路を削除";
          remove.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16m-10 0V4h4v3m4 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>';
          remove.onclick=()=>void deleteRoute(route,row,small);
          row.append(remove);
        }
        libraryList.append(row);
      }
      updateDisplayChecks();
      libraryPreviews.forEach(preview=>preview.start());
    } catch {libraryStatus.textContent="経路を読み込めませんでした。";}
  };
  byId("route-library-close").onclick=()=>library.close();
  byId("route-new").onclick=()=>void switchRoute(null);
  library.addEventListener("close",()=>{libraryPreviews.splice(0).forEach(preview=>preview.remove());});
  library.addEventListener("cancel",event=>{if(deleting)event.preventDefault();});
  let recipients=new Map();
  share.onclick=()=>{
    if(activeRoute&&!activeRoute.canManage){
      const requestedId=String(routeId);
      window.StepBySharingControls.openShareRoster(async()=>{
        const {routes}=await request(api+"routes");
        const route=routes.find(item=>String(item.id)===requestedId);
        if(!route)throw Error();
        return {owner:{id:route.ownerId,username:route.ownerName},users:route.recipients,ownerBlocked:route.ownerBlocked};
      });
      return;
    }
    if(!name.value.trim()){name.value="";name.reportValidity();return;}
    if(!validDraft(snapshot())){status.textContent="地図から経路に含める情報を選んでください。";return;}
    const current=activeRoute?.recipients||[];
    recipients=new Map(current.map(user=>[String(user.id),user]));
    const changed=()=>{save.disabled=!routeId&&!recipients.size;};
    save.disabled=true;
    dialogStatus.textContent="";
    picker.replaceChildren(window.StepBySharingControls.recipientSearch({
      saved:true,loadSelected:async()=>current,onSelect:user=>{
        if(recipients.size>=30)throw Error();
        recipients.set(String(user.id),user);
        changed();
      },onRemove:user=>{recipients.delete(String(user.id));changed();}
    }));
    dialog.showModal();
  };
  cancel.onclick=()=>dialog.close();
  save.onclick=async()=>{
    save.disabled=cancel.disabled=true;
    picker.inert=true;
    try {
      if(!await saveRoute([...recipients.keys()]))return;
      activeRoute={...activeRoute,canManage:true,recipients:[...recipients.values()]};
      dialog.close();
      status.textContent="経路の共有先を更新しました。";
    } catch(error) {
      dialogStatus.textContent=error.message==="route_recipient_unavailable"
        ?window.StepBySharingControls.recipientUnavailableMessage
        :"経路を保存できませんでした。もう一度お試しください。";
    } finally {picker.inert=false;save.disabled=cancel.disabled=false;}
  };
  dialog.addEventListener("cancel",event=>{if(cancel.disabled)event.preventDefault();});
  function setupCurrentLocationCenter() {
    const {row,input}=window.StepBySharingControls.publicationSwitch("現在地の中央表示");
    byId("route-center-control").append(row);
    const feedback=byId("route-center-status"),geo=navigator.geolocation;
    let watch=null,generation=0;
    function stop(){
      generation++;
      if(watch!==null)geo.clearWatch(watch);
      watch=null;
    }
    function start(){
      stop();
      feedback.textContent="";
      if(!input.checked)return;
      if(!geo?.watchPosition){
        input.checked=false;
        feedback.textContent="このブラウザでは現在地を取得できません。";
        return;
      }
      const request=generation;
      feedback.textContent="現在地を取得しています…";
      watch=geo.watchPosition(({coords})=>{
        if(request!==generation||!input.checked)return;
        if(!Number.isFinite(coords.latitude)||!Number.isFinite(coords.longitude))return;
        mainMap.setView([coords.latitude,coords.longitude],mainMap.getZoom(),{animate:false});
        feedback.textContent="";
      },error=>{
        if(request!==generation||!input.checked)return;
        if(error.code===1){stop();input.checked=false;feedback.textContent="現在地の表示には位置情報の許可が必要です。";}
        else feedback.textContent="現在地を取得できませんでした。取得でき次第、地図を中央に合わせます。";
      },{enableHighAccuracy:true,maximumAge:5000,timeout:12000});
    }
    input.addEventListener("change",start);
    window.addEventListener("pagehide",stop);
    window.addEventListener("pageshow",event=>{if(event.persisted&&input.checked)start();});
  }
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
      currentUserId=me.user?.userId;
      const records=[
        ...paths.paths.map(row=>({key:"path:"+row.session_id,kind:"path",ref:{sessionId:row.session_id},
          coords:pathCoordinates(row),title:row.tags?.join("・")||"道情報",createdAt:row.created_at,mine:owned(row.user_id)})),
        ...places.points.map(row=>({key:"place:"+row.id,kind:"place",ref:{pointId:String(row.id)},
          coords:[[row.lat,row.lng]],title:row.tags?.join("・")||"地点情報",createdAt:row.createdAt,mine:owned(row.createdBy)}))
      ].filter(record=>record.coords.length&&record.coords.every(([lat,lng])=>Number.isFinite(lat)&&Number.isFinite(lng)));
      for(const record of records)sources.set(record.key,record);
      form.hidden=actions.hidden=false;
      mainMap=L.map("route-map",{preferCanvas:false}).setView([34.665,133.918],15);
      L.tileLayer(tileUrl,{maxZoom:19,attribution:"&copy; OpenStreetMap contributors"}).addTo(mainMap);
      const bounds=L.latLngBounds([]);
      for(const record of sources.values()) {
        addSourceLayer(record);record.coords.forEach(coordinate=>bounds.extend(coordinate));
      }
      if(bounds.isValid())mainMap.fitBounds(bounds,{padding:[22,22],maxZoom:17});
      setupCurrentLocationCenter();
      status.textContent=sources.size?"":"経路に追加できる道情報・地点情報はまだありません。";
      lastSaved=JSON.stringify(snapshot());
      const requestedId=new URLSearchParams(location.search).get("routeId");
      if(requestedId&&/^[1-9]\d{0,17}$/.test(requestedId)){
        try {
          const {routes}=await request(api+"routes");
          const route=routes.find(item=>String(item.id)===requestedId);
          if(route&&!routeId&&!name.value&&!selected.size)loadRoute(route);
          else if(!route)status.textContent="この経路は見つからないか、閲覧できません。";
        } catch {status.textContent="指定された経路を読み込めませんでした。";}
      }
    } catch {status.textContent="地図情報を取得できませんでした。画面を再読み込みしてください。";}
  }
  function addSourceLayer(record) {
    const isLine=record.kind==="path"&&record.coords.some(([lat,lng])=>lat!==record.coords[0][0]||lng!==record.coords[0][1]);
    const options={color:palette.inactive,fillColor:palette.inactive,bubblingMouseEvents:false};
    record.layer=(record.kind==="place"
      ? L.marker(record.coords[0],{icon:pinIcon(),keyboard:false,bubblingMouseEvents:false})
      : isLine ? L.polyline(record.coords,{...options,weight:5})
      : L.circleMarker(record.coords[0],{...options,radius:3,weight:0,fillOpacity:1})).addTo(mainMap);
    record.layer.on("click",()=>toggle(record));
    const node=record.layer.getElement();
    if(node) {
      node.setAttribute("tabindex","0");node.setAttribute("role","button");node.setAttribute("aria-label",record.title);
      node.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();toggle(record);}});
    }
    paint(record);
  }
  void init();
})();
