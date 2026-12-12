"use strict";
(() => {
  if (window.APP_CONFIG?.ENVIRONMENT !== "alpha") return;
  const panel = document.getElementById("alpha-sharing-panel");
  const form = document.getElementById("alpha-sharing-search");
  const status = document.getElementById("alpha-sharing-status");
  const list = document.getElementById("alpha-sharing-users");
  if (!panel || !form || !status || !list) return;
  panel.hidden = false;
  const send = (path, options) => window.AuthToken.authFetch("/api/alpha-sharing/" + path, options);
  let version = 0;
  async function load() {
    const request = ++version;
    status.textContent = "読み込み中…";
    const q = new URLSearchParams({q:form.elements.query.value});
    try {
      const res = await send("users?" + q);
      if (!res.ok) throw Error();
      const {users} = await res.json();
      if (request !== version) return;
      list.replaceChildren();
      for (const user of users) {
        const row = document.createElement("li");
        row.append(document.createTextNode(user.username || "名前未設定"));
        for (const [kind, on, off] of [["bookmarked","ブックマーク","ブックマークを外す"],["blocked","ブロック","ブロックを解除"]]) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = user[kind] ? off : on;
          button.onclick = async () => {
            button.disabled = true;
            try {
              const saved = await send("contact",{method:"POST",headers:{"Content-Type":"application/json"},
                body:JSON.stringify({peerId:user.id,kind,enabled:!user[kind]})});
              if (!saved.ok) throw Error();
              await load();
            } catch { status.textContent = "設定を保存できませんでした。"; }
            finally { button.disabled = false; }
          };
          row.append(" ",button);
        }
        list.append(row);
      }
      status.textContent = users.length ? "" : "該当するユーザーはいません。";
    } catch {
      if (request === version) status.textContent = "共有先を取得できませんでした。";
    }
  }
  form.addEventListener("submit", event => {event.preventDefault(); void load();});
  panel.addEventListener("toggle", () => {if (panel.open) void load();});
})();
