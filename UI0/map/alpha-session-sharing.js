"use strict";
window.StepByMountAlphaSessionSharing = host => {
  const sessionId = host.dataset.sessionId;
  const api = "/api/alpha-sharing/";
  const list = document.createElement("ul");
  const status = document.createElement("p");
  status.setAttribute("role","status");
  const heading = document.createElement("h3");
  heading.textContent = "現在の共有先";
  const recipients = new Set();
  async function request(path, body) {
    const response = await window.AuthToken.authFetch(api+path,body ? {
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sessionId,...body})
    } : {cache:"no-store"});
    if (!response.ok) throw Error();
    return response.json();
  }
  const action = (title, label, run) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = title;
    button.setAttribute("aria-label",label);
    button.onclick = async () => {
      button.disabled = true;
      try { await run(); }
      catch { status.textContent = "共有設定を変更できませんでした。"; }
      finally { button.disabled = false; }
    };
    return button;
  };
  async function refresh() {
    const {users} = await request("session-recipients?"+new URLSearchParams({sessionId}));
    recipients.clear();
    list.replaceChildren();
    if (!users.length) {
      const empty = document.createElement("li");
      empty.textContent = "共有している人はいません。";
      list.append(empty);
    }
    for (const user of users) {
      recipients.add(String(user.id));
      const row = document.createElement("li");
      row.append(user.username,action("削除",user.username+"への共有を解除",async () => {
        await request("ungrant",{peerId:user.id});
        status.textContent = "共有を解除しました。";
        await refresh();
      }));
      list.append(row);
    }
  }
  const search=window.StepBySharingControls.recipientSearch({saved:true,exclude:id=>recipients.has(id),onSelect:async user=>{
    const result=await request("grant",{peerId:user.id});
    if(!result.shared)throw Error();
    await refresh();
  }});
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
  host.append(search,heading,list,status);
  void refresh().catch(() => {status.textContent = "共有先一覧を取得できませんでした。";});
};
