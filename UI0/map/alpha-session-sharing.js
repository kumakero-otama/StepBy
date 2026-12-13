"use strict";
window.StepByMountAlphaSessionSharing = host => {
  const sessionId = host.dataset.sessionId;
  const api = "/api/alpha-sharing/";
  const status = document.createElement("p");
  status.setAttribute("role","status");
  async function request(path, body) {
    const response = await window.AuthToken.authFetch(api+path,body ? {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sessionId,...body})
    } : {cache:"no-store"});
    if (!response.ok) throw Error();
    return response.json();
  }
  const search=window.StepBySharingControls.recipientSearch({
    saved:true,
    loadSelected:async()=> (await request("session-recipients?"+new URLSearchParams({sessionId}))).users,
    onSelect:async user=>{if(!(await request("grant",{peerId:user.id})).shared)throw Error();},
    onRemove:user=>request("ungrant",{peerId:user.id})
  });
  if (host.dataset.canPublish === "true") {
    const {row,input}=window.StepBySharingControls.publicationSwitch("StepBy内に公開");
    let confirmed=host.dataset.public === "true";
    input.checked=confirmed;
    input.onchange=async()=>{
      input.disabled=true;
      try {
        const data=await request("session-publication",{publicationLevel:input.checked ? 2 : 0});
        confirmed=data.publicationLevel===2;
        status.textContent="公開範囲を保存しました。";
      } catch {status.textContent="公開範囲を変更できませんでした。";}
      finally {input.checked=confirmed;input.disabled=false;}
    };
    host.prepend(row);
  }
  host.append(search,status);
};
