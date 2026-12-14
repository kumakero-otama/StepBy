"use strict";
window.StepByMountAlphaSessionSharing = (host, actions) => {
  const sessionId = host.dataset.sessionId;
  const api = "/api/alpha-sharing/";
  async function request(path, body) {
    const response = await window.AuthToken.authFetch(api+path,body ? {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sessionId,...body})
    } : {cache:"no-store"});
    if (!response.ok) throw Error();
    return response.json();
  }
  const {shareButton}=window.StepBySharingControls.sharingEditor(host,{
    publicationActions:actions,
    isPublic:host.dataset.public==="true",
    canPublish:host.dataset.canPublish==="true",
    loadSelected:async()=> (await request("session-recipients?"+new URLSearchParams({sessionId}))).users,
    setPublication:enabled=>request("session-publication",{publicationLevel:enabled?2:0}),
    changeGrant:async(peerId,remove)=>{
      const data=await request(remove?"ungrant":"grant",{peerId});
      if(!remove&&!data.shared)throw Error();
    }
  });
  actions?.append(shareButton);
};
