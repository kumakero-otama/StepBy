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
    changeGrant:async(peerId,remove)=>{
      const response=await fetchSharing(remove?"ungrant":"grant",{peerId});
      await window.StepBySharingControls.readGrantResult(response,remove);
    }
  });
  actions?.append(shareButton);
};
