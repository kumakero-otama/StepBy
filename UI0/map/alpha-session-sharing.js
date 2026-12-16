"use strict";
window.StepByMountAlphaSessionSharing = (host, actions) => {
  const sessionId = host.dataset.sessionId;
  const api = "/api/alpha-sharing/";
  function fetchSharing(path,body) {
    return window.AuthToken.authFetch(api+path,body ? {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sessionId,...body})
    } : {cache:"no-store"});
  }
  async function request(path,body) {
    const response=await fetchSharing(path,body);
    if (!response.ok) throw Error();
    return response.json();
  }
  const {shareButton}=window.StepBySharingControls.sharingEditor(host,{
    publicationActions:actions,
    isPublic:host.dataset.public==="true",
    canPublish:host.dataset.canPublish==="true",
    loadSelected:async()=> (await request("session-recipients?"+new URLSearchParams({sessionId}))).users,
    setPublication:enabled=>request("session-publication",{publicationLevel:enabled?2:0}),
    replaceRecipients:async recipientIds=>{
      const response=await fetchSharing("replace-recipients",{recipientIds});
      await window.StepBySharingControls.readGrantResult(response,false,{replacement:true});
    }
  });
  actions?.append(shareButton);
};
window.StepByMountPathSenderBlock=async host=>{
  const auth=(path,options)=>window.AuthToken.authFetch("/api/alpha-sharing/"+path,options);
  const params=new URLSearchParams({sessionId:host.dataset.pathSharedFrom});
  try {
    const response=await auth("session-recipients?"+params,{cache:"no-store"});
    if(!response.ok||!host.isConnected)return;
    const {owner,ownerBlocked}=await response.json();
    const peerId=String(owner?.id);
    if(!host.isConnected||!owner?.username||!(/^[1-9]\d{0,17}$/).test(peerId))return;
    const block=document.createElement("button"),undo=document.createElement("button"),status=document.createElement("span");
    const icon=document.createElement("img");
    icon.src="../assets/buttons/block_sender.png";icon.alt="";
    block.type=undo.type="button";
    block.className="alpha-share-roster-block";
    block.setAttribute("aria-label",`${owner.username}さんをブロック`);
    block.append(icon);
    undo.className="alpha-share-roster-unblock";
    undo.textContent="ブロックを元に戻す";
    status.setAttribute("role","status");
    let blocked=ownerBlocked===true;
    const render=()=>{
      block.hidden=blocked;undo.hidden=!blocked;
      status.textContent=blocked?"このユーザーはすでにブロックされています。":"";
    };
    const update=async enabled=>{
      block.disabled=undo.disabled=true;
      try{
        const result=await auth("contact",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({kind:"blocked",peerId,enabled})});
        if(!result.ok)throw Error();
        blocked=enabled;render();
      } catch {
        status.textContent=blocked?"ブロックを解除できませんでした。":"ブロックできませんでした。";
      } finally {block.disabled=undo.disabled=false;}
    };
    block.onclick=()=>{if(window.confirm(`${owner.username}さんをブロックします。よろしいですか？\nこれまでに共有された情報は引き続き表示されます。`))return update(true);};
    undo.onclick=()=>update(false);
    host.append(block,undo,status);
    render();
  } catch { /* 詳細カード自体は表示したままにする。 */ }
};
