"use strict";
(() => {
  if (window.APP_CONFIG?.ENVIRONMENT !== "alpha") return;
  const lang = document.documentElement.lang.split("-")[0];
  const copy = ({
    en: {
      title:"Map publication settings", tactile:"Tactile paving: publish in StepBy",
      location:"Place reports: publish in StepBy", point:"Publish in StepBy",
      hint:"Changes apply only to new records.", loading:"Loading visibility settings…",
      failure:"Could not load visibility settings. Try again before posting.",
      review:"Check the visibility setting, then press Post again.",
      saved:"Saved.", failedSave:"Could not save visibility settings. Try again.",
      media:"Remove the photos or choose to publish. Private photos are not supported yet."
    },
    hi: {
      title:"मानचित्र की प्रकाशन सेटिंग", tactile:"स्पर्शनीय फ़र्श: StepBy में प्रकाशित करें",
      location:"स्थान रिपोर्ट: StepBy में प्रकाशित करें", point:"StepBy में प्रकाशित करें",
      hint:"बदलाव केवल नए रिकॉर्ड पर लागू होंगे।", loading:"दृश्यता सेटिंग लोड हो रही हैं…",
      failure:"दृश्यता सेटिंग लोड नहीं हुई। पोस्ट करने से पहले फिर कोशिश करें।",
      review:"दृश्यता सेटिंग जाँचें, फिर पोस्ट करें।",
      saved:"सहेजा गया।", failedSave:"दृश्यता सेटिंग सहेजी नहीं गई। फिर कोशिश करें।",
      media:"फ़ोटो हटाएँ या प्रकाशित करें। निजी फ़ोटो अभी उपलब्ध नहीं हैं।"
    }
  })[lang] || {
    title:"地図の公開範囲", tactile:"点字ブロックをStepByに公開する",
    location:"地点情報をStepByに公開する", point:"StepByに公開する",
    hint:"変更はこれから保存する記録にだけ適用されます。", loading:"公開設定を読み込み中…",
    failure:"公開設定を取得できませんでした。もう一度お試しください。",
    review:"公開設定を確認してから、もう一度「投稿する」を押してください。",
    saved:"保存しました。", failedSave:"公開設定を保存できませんでした。もう一度お試しください。",
    media:"写真を外すか、公開を選んでください。非公開の写真にはまだ対応していません。"
  };
  async function getDefaults() {
    const response = await window.AuthToken.authFetch("/api/alpha-sharing/defaults", {cache:"no-store"});
    if (!response.ok) throw new Error(copy.failure);
    const data = await response.json();
    if (![0,2].includes(data.tactile_level) || ![0,1].includes(data.location_level) ||
        typeof data.is_pro !== "boolean") throw new Error(copy.failure);
    return data;
  }
  function toggle(labelText) {
    const row = document.createElement("label");
    row.style.cssText = "display:flex;align-items:center;gap:.5em;padding:.25em 0";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.style.accentColor = "#238c80";
    input.disabled = true;
    row.append(input, labelText);
    return { row, input };
  }
  function status() {
    const node = document.createElement("p");
    node.setAttribute("role", "status");
    return node;
  }
  function settingsSwitch(labelText) {
    const row = document.createElement("div");
    row.className = "record-toggle";
    const title = document.createElement("span");
    title.className = "record-title";
    title.textContent = labelText;
    const off = document.createElement("span");
    const on = document.createElement("span");
    off.className = on.className = "record-label";
    off.textContent = "OFF";
    on.textContent = "ON";
    const control = document.createElement("label");
    control.className = "switch";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.disabled = true;
    input.setAttribute("role","switch");
    input.setAttribute("aria-label",labelText);
    const slider = document.createElement("span");
    slider.className = "slider";
    slider.setAttribute("aria-hidden","true");
    control.append(input,slider);
    row.append(title,off,control,on);
    return {row,input};
  }
  function publicNotice({row,input}) {
    const notice = document.createElement("span");
    notice.style.cssText = "color:#b42318;font-weight:700;flex-basis:100%;";
    notice.setAttribute("aria-live","polite");
    row.style.flexWrap = "wrap";
    row.append(notice);
    const update = () => {
      notice.textContent = !input.disabled && input.checked
        ? ({en:"This record will be published in StepBy.",hi:"यह रिकॉर्ड StepBy में प्रकाशित होगा।"})[lang]
          || "この記録はStepByに公開されます。"
        : "";
    };
    input.addEventListener("change",update);
    update();
    return update;
  }
  const settingsMount = document.getElementById("alpha-publication-settings");
  if (settingsMount) {
    settingsMount.hidden = true;
    void getDefaults().then(data => {settingsMount.hidden = !data.is_pro;}).catch(() => {});
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "accordion-trigger";
    trigger.setAttribute("aria-expanded","false");
    trigger.setAttribute("aria-controls","alpha-publication-panel");
    const title = document.createElement("span");
    title.className = "accordion-trigger-label";
    const icon = document.createElement("span");
    icon.className = "accordion-trigger-icon";
    icon.setAttribute("aria-hidden","true");
    title.append(icon,copy.title);
    trigger.append(title);
    const panel = document.createElement("div");
    panel.id = "alpha-publication-panel";
    panel.className = "accordion-panel";
    panel.hidden = true;
    const hint = document.createElement("p");
    hint.textContent = copy.hint;
    const tactile = settingsSwitch(copy.tactile);
    const location = settingsSwitch(copy.location);
    const feedback = status();
    hint.className = "map-display-note";
    const group = document.createElement("div");
    group.className = "setting-group";
    group.append(tactile.row,location.row,hint,feedback);
    panel.append(group);
    settingsMount.append(trigger,panel);
    let isPro = false;
    let busy = false;
    let confirmed;
    const disable = value => {
      tactile.input.disabled = value || !isPro;
      location.input.disabled = value || !isPro;
    };
    const showValues = data => {
      tactile.input.checked = data.tactile_level === 2;
      location.input.checked = data.location_level === 1;
    };
    trigger.addEventListener("click", async () => {
      panel.hidden = !panel.hidden;
      trigger.setAttribute("aria-expanded",String(!panel.hidden));
      if (panel.hidden || busy) return;
      busy = true;
      disable(true);
      feedback.textContent = copy.loading;
      try {
        const data = await getDefaults();
        isPro = data.is_pro;
        settingsMount.hidden = !isPro;
        confirmed = data;
        showValues(data);
        disable(false);
        feedback.textContent = "";
      } catch { feedback.textContent = copy.failure; }
      finally { busy = false; }
    });
    const saveChange = async () => {
      if (busy || !isPro) return;
      busy = true;
      const next = {tactileLevel:tactile.input.checked ? 2 : 0,locationLevel:location.input.checked ? 1 : 0};
      disable(true);
      try {
        const response = await window.AuthToken.authFetch("/api/alpha-sharing/defaults", {
          method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(next)
        });
        if (!response.ok) throw new Error(copy.failedSave);
        confirmed = {tactile_level:next.tactileLevel,location_level:next.locationLevel};
        feedback.textContent = copy.saved;
      } catch {
        if (confirmed) showValues(confirmed);
        feedback.textContent = copy.failedSave;
      }
      finally { busy = false; disable(false); }
    };
    tactile.input.addEventListener("change",saveChange);
    location.input.addEventListener("change",saveChange);
  }

  function sharePicker() {
    const share = document.createElement("select");
    const shareLabel = document.createElement("label");
    shareLabel.append(document.createTextNode(document.documentElement.lang === "ja" ? "共有先（任意） " : "Share with (optional) "), share);
    share.add(new Option(document.documentElement.lang === "ja" ? "指定しない" : "None", ""));
    const addedIds = new Set();
    function addUser(user) {
      const id = String(user.id);
      if (!addedIds.has(id)) {
        share.add(new Option(user.username, id));
        addedIds.add(id);
      }
      return id;
    }
    void window.AuthToken.authFetch("/api/alpha-sharing/users?q=").then(async response => {
      if (!response.ok) return;
      for (const user of (await response.json()).users) if (user.bookmarked && !user.blocked) {
        addUser(user);
      }
    }).catch(() => {});
    return {share,shareLabel,addUser};
  }

  function pointShareSearch(share, addUser) {
    const ja = lang === "ja";
    const box = document.createElement("div");
    const input = document.createElement("input");
    input.type = "search";
    input.placeholder = ja ? "ユーザー名で検索" : "Search by username";
    input.setAttribute("aria-label",input.placeholder);
    input.style.cssText = "width:100%;min-width:0;box-sizing:border-box;";
    const feedback = status();
    const results = document.createElement("div");
    let version = 0;
    let timer;
    async function search() {
      const request = ++version;
      const q = input.value.trim();
      results.replaceChildren();
      if (!q) { feedback.textContent = ""; return; }
      feedback.textContent = ja ? "検索中…" : "Searching…";
      try {
        const response = await window.AuthToken.authFetch("/api/alpha-sharing/users?" + new URLSearchParams({q}));
        if (!response.ok) throw Error();
        const {users} = await response.json();
        if (request !== version) return;
        for (const user of users.filter(item => !item.blocked)) {
          const choose = document.createElement("button");
          choose.type = "button";
          choose.textContent = user.username;
          choose.onclick = () => {
            share.value = addUser(user);
            results.replaceChildren();
            input.value = "";
            feedback.textContent = ja ? "共有先に選択しました。" : "Recipient selected.";
          };
          results.append(choose);
        }
        feedback.textContent = results.children.length ? (ja ? "名前を選ぶと共有先に設定されます。" : "Choose a name to select the recipient.")
          : (ja ? "該当するユーザーはいません。" : "No users found.");
      } catch {
        if (request === version) feedback.textContent = ja ? "検索できませんでした。もう一度お試しください。" : "Search failed. Try again.";
      }
    }
    input.addEventListener("input", () => {
      ++version;
      results.replaceChildren();
      feedback.textContent = "";
      clearTimeout(timer);
      if (input.value.trim()) timer = setTimeout(search,300);
    });
    input.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      clearTimeout(timer);
      void search();
    });
    const label = document.createElement("label");
    label.append(ja ? "ユーザー検索" : "Find users",input);
    box.append(label,feedback,results);
    return box;
  }

  const pointMount = document.getElementById("alpha-point-publication");
  if (pointMount) {
    const point = toggle(copy.point);
    const updateNotice = publicNotice(point);
    const feedback = status();
    const {share,shareLabel,addUser} = sharePicker();
    const recipients = document.createElement("div");
    const fields = document.createElement("div");
    fields.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.75rem;align-items:start;";
    share.style.cssText = "display:block;width:100%;min-width:0;";
    fields.append(shareLabel,pointShareSearch(share,addUser));
    recipients.append(fields);
    pointMount.append(point.row, recipients, feedback);
    point.row.hidden = recipients.hidden = true;
    // Inline flex would override the hidden UA stylesheet.
    point.row.style.display = "none";
    let isPro = null;
    let ready;
    function prepare() {
      if (!ready) {
        feedback.textContent = copy.loading;
        ready = getDefaults().then(data => {
          isPro = data.is_pro;
          point.row.hidden = recipients.hidden = !isPro;
          point.row.style.display = isPro ? "flex" : "none";
          point.input.checked = data.location_level === 1;
          point.input.disabled = false;
          updateNotice();
          feedback.textContent = "";
          return true;
        }).catch(() => {
          ready = undefined;
          feedback.textContent = copy.failure;
          return false;
        });
      }
      return ready;
    }
    window.StepByAlphaPointPublication = async imageCount => {
      if (isPro === false) return {};
      if (point.input.disabled) {
        const loaded = await prepare();
        if (isPro === false) return {};
        // 読み込み待ちの押下で、まだ画面で確認していない公開設定を確定しない。
        throw new Error(loaded ? copy.review : copy.failure);
      }
      const level = point.input.checked ? 1 : 0;
      if (level === 0 && imageCount) throw new Error(copy.media);
      return {publicationLevel:level,...(share.value ? {sharePeerId:share.value} : {})};
    };
    void prepare();
  }

  const traceMount = document.getElementById("alpha-trace-publication");
  if (traceMount) {
    window.StepByAlphaTracePublication = isPro => {
      const {share,shareLabel} = sharePicker();
      share.id = "alpha-trace-share-peer";
      if (!isPro) {
        traceMount.replaceChildren(shareLabel);
        return Promise.resolve(() => 2);
      }
      // チェック欄は保存する記録ごとに初期化し、前回の選択を引き継がない。
      const selected = toggle(copy.point);
      const updateNotice = publicNotice(selected);
      selected.row.dataset.alphaTracePublic = "true";
      const feedback = status();
      feedback.textContent = copy.loading;
      traceMount.replaceChildren(selected.row, shareLabel, feedback);
      return getDefaults().then(data => {
        if (!data.is_pro) throw new Error(copy.failure);
        selected.input.checked = data.tactile_level === 2;
        selected.input.disabled = false;
        updateNotice();
        feedback.textContent = "";
        return () => selected.input.checked ? 2 : 0;
      }).catch(() => {
        feedback.textContent = copy.failure;
        return null;
      });
    };
  }
})();
