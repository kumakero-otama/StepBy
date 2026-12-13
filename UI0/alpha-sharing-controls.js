"use strict";
(() => {
  if (window.APP_CONFIG?.ENVIRONMENT !== "alpha") return;
  const ja = document.documentElement.lang === "ja";
  const element = (name,text) => {
    const el = document.createElement(name);
    if (text) el.textContent = text;
    return el;
  };
  function publicationSwitch(text) {
    const row = element("div");
    row.className = "alpha-publication-switch-row";
    const caption = element("span",text);
    const control = element("label");
    control.className = "alpha-publication-switch-control";
    const input = element("input");
    input.type = "checkbox";
    input.setAttribute("role","switch");
    input.setAttribute("aria-label",text);
    const track = element("span");
    track.setAttribute("aria-hidden","true");
    control.append(input,track);
    const group = element("span");
    group.className = "alpha-publication-switch-group";
    const off = element("span","OFF"), on = element("span","ON");
    off.setAttribute("aria-hidden","true");
    on.setAttribute("aria-hidden","true");
    group.append(off,control,on);
    row.append(caption,group);
    return {row,input};
  }
  function recipientSearch({onSelect,onRemove,loadSelected, saved=false}) {
    const row=element("div");
    row.className="alpha-recipient-search";
    const input=element("input");
    input.type="search";input.maxLength=50;
    input.placeholder=ja ? "共有先を選ぶ" : "Choose a recipient";
    input.setAttribute("aria-label",input.placeholder);
    const results=element("ul"), status=element("p");
    const chips=element("div");
    chips.className="alpha-recipient-chips";
    status.setAttribute("role","status");
    const selected=new Map();
    let sequence=0,timer;
    function renderSelected() {
      chips.replaceChildren();
      for (const [id,user] of selected) {
        const chip=element("button",user.username+" ×");
        chip.type="button";
        chip.setAttribute("aria-label",user.username+(ja?"への共有を解除":" — remove recipient"));
        chip.onclick=async()=>{
          chip.disabled=true;
          try {
            await onRemove?.(user);
            selected.delete(id);
            renderSelected();
            status.textContent="";
          } catch {
            status.textContent=ja?"共有を解除できませんでした。":"Could not remove this recipient.";
            chip.disabled=false;
          }
        };
        chips.append(chip);
      }
    }
    if (loadSelected) {
      input.disabled=true;
      void loadSelected().then(users=>{
        for (const user of users) selected.set(String(user.id),user);
        renderSelected();
      }).catch(()=>{status.textContent=ja?"共有先を取得できませんでした。":"Could not load recipients.";})
        .finally(()=>{input.disabled=false;});
    }
    async function search(version) {
      try {
        const response=await window.AuthToken.authFetch("/api/alpha-sharing/users?"+new URLSearchParams({q:input.value.trim()}));
        if (!response.ok) throw Error();
        const {users}=await response.json();
        if(version!==sequence)return;
        for(const user of users) {
          if(user.blocked || selected.has(String(user.id)))continue;
          const li=element("li"),button=element("button",user.username);
          button.type="button";
          button.onclick=async()=>{
            button.disabled=true;
            try {
              await onSelect(user);
              if(!saved)selected.clear();
              selected.set(String(user.id),user);
              renderSelected();
              ++sequence;
              input.value="";
              results.replaceChildren();
              status.textContent="";
            } catch {status.textContent=ja?"共有先を設定できませんでした。":"Could not set this recipient.";}
            finally{button.disabled=false;}
          };
          li.append(button);results.append(li);
        }
        status.textContent=results.children.length ? "" : (ja?"該当する共有先はありません。":"No recipients found.");
      } catch {if(version===sequence)status.textContent=ja?"ユーザーを検索できませんでした。":"User search failed.";}
    }
    const queue=()=>{
      const version=++sequence;
      results.replaceChildren();
      clearTimeout(timer);
      timer=setTimeout(()=>void search(version),250);
    };
    input.addEventListener("input",queue);
    input.addEventListener("focus",queue);
    input.addEventListener("keydown",event=>{
      if(event.key==="Enter"&&!event.isComposing){event.preventDefault();clearTimeout(timer);results.replaceChildren();void search(++sequence);}
    });
    row.append(input,chips,status,results);
    return row;
  }
  window.StepBySharingControls={publicationSwitch,recipientSearch};
})();
