"use strict";
window.StepByMountAlphaSessionSharing = host => {
  const sessionId = host.dataset.sessionId;
  const api = "/api/alpha-sharing/";
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "共有先を選ぶ";
  search.setAttribute("aria-label",search.placeholder);
  search.maxLength = 50;
  const choices = document.createElement("ul");
  const list = document.createElement("ul");
  const status = document.createElement("p");
  status.setAttribute("role","status");
  const heading = document.createElement("h3");
  heading.textContent = "現在の共有先";
  const hint = document.createElement("p");
  hint.textContent = "名前を選ぶと、その人に共有します。";
  const recipients = new Set();
  let version = 0, timer;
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
  function queueSearch() {
    const seq = ++version;
    clearTimeout(timer);
    choices.replaceChildren();
    timer = setTimeout(async () => {
      try {
        const {users} = await request("users?"+new URLSearchParams({q:search.value.trim()}));
        if (seq !== version) return;
        for (const user of users) {
          if (user.blocked || recipients.has(String(user.id))) continue;
          const row = document.createElement("li");
          row.append(action(user.username,user.username+"に共有する",async () => {
            const result = await request("grant",{peerId:user.id});
            if (!result.shared) throw Error();
            ++version;
            search.value = "";
            choices.replaceChildren();
            status.textContent = "共有しました。";
            await refresh();
          }));
          choices.append(row);
        }
      } catch { if (seq === version) status.textContent = "ユーザーを検索できませんでした。"; }
    },250);
  }
  search.addEventListener("focus",queueSearch);
  search.addEventListener("input",queueSearch);
  const toggle = host.querySelector('[role="switch"]');
  if (toggle) toggle.onclick = async () => {
    toggle.disabled = true;
    try {
      const next = toggle.getAttribute("aria-checked") === "true" ? 0 : 2;
      const data = await request("session-publication",{publicationLevel:next});
      toggle.setAttribute("aria-checked",String(data.publicationLevel === 2));
      status.textContent = "公開範囲を保存しました。";
    } catch { status.textContent = "公開範囲を変更できませんでした。"; }
    finally { toggle.disabled = false; }
  };
  host.append(search,hint,choices,heading,list,status);
  void refresh().catch(() => {status.textContent = "共有先一覧を取得できませんでした。";});
};
