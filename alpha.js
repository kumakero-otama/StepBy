"use strict";

const el = id => document.getElementById(id);
const pro = el("pro");
const kind = el("kind");
const toggle = el("public");
const defaults = () => ({ tactile: 2, location: pro.checked ? 0 : 1, proRoad: 0, route: 0 });
let levels = defaults();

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
  const blocked = recipient.value === "a" && el("blocked").checked;
  const level = levels[kind.value];
  const status = ["非公開", "StepBy内公開", "OSM確認待ち"][level];
  const entry = document.createElement("li");
  entry.textContent = option.textContent + " — " + status +
    (recipient.value && !blocked ? " ／ " + recipient.selectedOptions[0].textContent + "に共有" : "");
  el("records").prepend(entry);
  el("result").textContent = blocked ? "記録だけ保存しました。Aへの共有は行われませんでした。" : "テスト記録を保存しました。";
});
pro.dispatchEvent(new Event("change"));
