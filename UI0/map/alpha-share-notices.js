"use strict";
(() => {
  if (window.APP_CONFIG?.ENVIRONMENT !== "alpha") return;
  const url="/api/alpha-sharing/notices";
  const lang=document.documentElement.lang;
  let accepted=false, started=false;
  const message=({sender,kind})=>{
    const name=sender || (lang==="ja" ? "他のユーザー" : "Another user");
    if(lang==="en")return `${name} shared ${kind==="place"?"place information":"path information"} with you.`;
    if(lang==="hi")return `${name} ने आपके साथ ${kind==="place"?"स्थान":"मार्ग"} की जानकारी साझा की।`;
    return `${name}さんから${kind==="place"?"地点情報":"道情報"}が共有されました。`;
  };
  async function show() {
    if (!accepted || started || document.visibilityState==="hidden") return;
    started=true;
    try {
      const response=await window.AuthToken.authFetch(url,{cache:"no-store"});
      if(!response.ok)throw Error();
      const {notices}=await response.json();
      if(!notices.length)return;
      if(document.visibilityState==="hidden"){started=false;return;}
      const banner=document.createElement("div");
      banner.id="alpha-share-notice-banner";
      banner.className="map-changelog-banner is-visible";
      const list=document.createElement("ul");
      list.setAttribute("role","status");
      for(const notice of notices) {
        const li=document.createElement("li");
        const open=notice.kind==="place"&&/^[1-9]\d{0,17}$/.test(String(notice.pointId))
          ?()=>window.openMapPointDetails?.(notice.pointId)
          :notice.kind==="path"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(notice.sessionId))
          ?()=>window.openMapPathDetails?.(notice.sessionId,null,{readOnly:true})
          :null;
        if(open){
          const action=document.createElement("button");
          action.type="button";
          action.className="alpha-share-notice-link";
          action.textContent=message(notice);
          action.onclick=()=>{close.onclick();open();};
          li.append(action);
        } else li.textContent=message(notice);
        list.append(li);
      }
      const close=document.createElement("button");
      close.type="button";
      close.className="map-changelog-close";
      close.textContent=lang==="ja"?"閉じる":lang==="hi"?"बंद करें":"Close";
      banner.append(list,close);
      const position=()=>{
        const update=document.getElementById("map-changelog-banner");
        if(update)banner.style.top=`max(calc(56px + env(safe-area-inset-top)), ${Math.ceil(update.getBoundingClientRect().bottom)}px)`;
        else banner.style.top="";
      };
      const watcher=new MutationObserver(position);
      const updateParent=document.querySelector(".map-app-bar-spacer")?.parentElement || document.body;
      watcher.observe(updateParent,{childList:true});
      window.addEventListener("resize",position);
      close.onclick=()=>{
        watcher.disconnect();
        window.removeEventListener("resize",position);
        banner.remove();
      };
      document.body.append(banner);
      position();
      // 実際に表示した分だけ既読にする。取得しただけでは消えない。
      window.requestAnimationFrame(()=>{
        if(!banner.isConnected)return;
        void window.AuthToken.authFetch(url,{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({ids:notices.map(notice=>notice.id)})
        }).catch(()=>{});
      });
    } catch {started=false;}
  }
  try { accepted=sessionStorage.getItem("safetyConfirmAccepted.v1")==="1"; } catch {}
  document.getElementById("safety-confirm-accept")?.addEventListener("click",()=>{accepted=true;void show();});
  document.addEventListener("visibilitychange",()=>void show());
  window.addEventListener("online",()=>void show());
  if(accepted)void show();
})();
