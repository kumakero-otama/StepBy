"use strict";

const el = id => document.getElementById(id);
const pro = el("pro");
const kind = el("kind");
const toggle = el("public");
const defaults = () => ({ tactile: 2, location: pro.checked ? 0 : 1, proRoad: 0, route: 0 });
let levels = defaults();
const people = { me: "自分", a: "テスト利用者A", b: "テスト利用者B" };
const records = [];
const routes = [];
const bookmarks = new Set();
const actor = () => el("actor").value;
const visible = item => item.owner === actor() || item.shared === actor() || item.level > 0;
const editable = item => item.owner === actor() || item.shared === actor();

function renderRecords() {
  el("records").replaceChildren();
  for (const item of records.filter(visible).reverse()) {
    const row = document.createElement("li");
    const pick = document.createElement("input");
    pick.type = "checkbox";
    pick.value = item.id;
    const label = document.createElement("label");
    label.append(pick, " " + item.name + " — " + people[item.owner] + " ／ " + ["非公開","StepBy内公開","OSM確認待ち"][item.level]);
    row.append(label);
    if (editable(item)) {
      const edit = document.createElement("button");
      edit.textContent = "内容を編集";
      edit.onclick = () => {
        const value = window.prompt("記録名", item.name);
        if (value?.trim()) item.name = value.trim().slice(0,80);
        renderRecords();
      };
      row.append(edit);
    }
    if (item.owner === actor() && item.kind === "location") {
      const change = document.createElement("button");
      change.textContent = item.level ? "非公開にする" : "StepByに公開する";
      change.onclick = () => { item.level = item.level ? 0 : 1; renderRecords(); };
      row.append(change);
    }
    el("records").append(row);
  }
  el("demo-path").toggleAttribute("hidden", !records.some(item => item.kind === "tactile" && visible(item)));
  el("routes").replaceChildren(...routes.filter(route => route.owner === actor()).map(route => {
    const row = document.createElement("li");
    row.textContent = route.name + "：" + records.filter(item => route.ids.includes(item.id) && visible(item)).map(item => item.name).join(" → ");
    return row;
  }));
}

function renderUsers() {
  const root = el("user-results");
  root.replaceChildren();
  const query = el("user-search").value.trim();
  for (const [id, name] of Object.entries(people)) {
    if (id === actor() || (!query && !bookmarks.has(actor()+":"+id)) || !name.includes(query)) continue;
    const key = actor()+":"+id;
    const row = document.createElement("p");
    const select = document.createElement("button");
    select.type = "button";
    select.textContent = name + "を選択";
    select.onclick = () => { el("recipient").value = id; };
    const bookmark = document.createElement("button");
    bookmark.type = "button";
    bookmark.textContent = bookmarks.has(key) ? "ブックマークを外す" : "ブックマーク";
    bookmark.onclick = () => { if (!bookmarks.delete(key)) bookmarks.add(key); renderUsers(); };
    row.append(select, " ", bookmark);
    root.append(row);
  }
}

function render() {
  const type = kind.value;
  const isTactile = type === "tactile";
  const canToggle = type === "location" || (isTactile && pro.checked);
  el("visibility").hidden = !canToggle;
  toggle.disabled = !canToggle;
  toggle.checked = levels[type] !== 0;
  el("hint").textContent = isTactile && toggle.checked
    ? "公開すると、管理者の確認後にOpenStreetMapにも公開されます。α版からは送信しません。"
    : toggle.checked ? "StepBy内で全体公開します。" : "非公開。相手を指定した場合は、その相手にも共有します。";
}

pro.addEventListener("change", () => {
  levels = defaults();
  for (const option of kind.options) {
    option.disabled = !pro.checked && ["proRoad", "route"].includes(option.value);
  }
  if (kind.selectedOptions[0]?.disabled) kind.value = "tactile";
  el("route-panel").hidden = !pro.checked;
  render();
});
kind.addEventListener("change", render);
toggle.addEventListener("change", () => {
  levels[kind.value] = toggle.checked ? (kind.value === "tactile" ? 2 : 1) : 0;
  render();
});
el("preview").addEventListener("submit", event => {
  event.preventDefault();
  const option = kind.selectedOptions[0];
  if (!option || option.disabled) return;
  const recipient = el("recipient");
  const blocked = actor() === "me" && recipient.value === "a" && el("blocked").checked;
  const level = levels[kind.value];
  records.push({ id: String(records.length + 1), owner: actor(), name: option.textContent,
    level, kind: kind.value, shared: !blocked && recipient.value !== actor() ? recipient.value : "" });
  renderRecords();
  el("result").textContent = blocked ? "記録だけ保存しました。Aへの共有は行われませんでした。" : "テスト記録を保存しました。";
});
el("user-search").addEventListener("input", renderUsers);
el("actor").addEventListener("change", () => {
  el("recipient").replaceChildren(new Option("指定しない", ""), ...Object.entries(people)
    .filter(([id]) => id !== actor()).map(([id,name]) => new Option(name,id)));
  el("result").textContent = "";
  renderRecords();
  renderUsers();
});
el("make-route").addEventListener("click", () => {
  if (!pro.checked) return;
  const ids = [...el("records").querySelectorAll("input:checked")].map(input => input.value);
  const name = el("route-name").value.trim();
  if (!name || !ids.length) {
    el("result").textContent = "ルート名を入力し、記録を選んでください。";
    return;
  }
  routes.push({ name, ids, owner: actor() });
  renderRecords();
});
let recording = false;
el("record").onclick = () => {
  recording = !recording;
  el("record").textContent = recording ? "■ 記録終了" : "● 記録";
  if (!recording) {
    kind.value = "tactile";
    render();
    el("preview").scrollIntoView({block:"start"});
  }
};
el("point").onclick = () => {
  kind.value = "location";
  render();
  el("preview").scrollIntoView({block:"start"});
};
pro.dispatchEvent(new Event("change"));
el("actor").dispatchEvent(new Event("change"));
